//! Render the active world's satellite layer directly from local Arma archives.
//! No extracted assets, virtual paths or client-supplied filenames reach HTTP.
use crate::marker_icons::{MarkerIconService, PboEntry, PboLocation, decode_mip, read_pbo_table};
use ctab_web_protocol::TerrainInfo;
use image::{ExtendedColorType, ImageEncoder, RgbImage, RgbaImage, codecs::png::PngEncoder};
use std::collections::HashMap;
use std::fs::File;
use std::os::windows::fs::FileExt;
use std::sync::Arc;
use texpresso::Format;
use tokio::sync::{Mutex, Semaphore};

const TILE: u32 = 256;
const MAX_AXIS: u32 = 128;
const MAX_MATERIAL: usize = 32 * 1024;
const MAX_LAYER_REFERENCE: usize = 512;
const MAX_WORLD_SCAN: usize = 64 * 1024 * 1024;
type Cell = (u32, u32);

#[derive(Clone, Debug)]
struct Asset {
    file: Arc<File>,
    entry: PboEntry,
}

impl Asset {
    fn read(&self, start: usize, length: usize) -> Option<Vec<u8>> {
        if start.checked_add(length)? > self.entry.size as usize || length > 4 * 1024 * 1024 {
            return None;
        }
        let mut bytes = vec![0; length];
        let mut count = 0;
        while count < length {
            let n = self
                .file
                .seek_read(
                    &mut bytes[count..],
                    self.entry.offset + (start + count) as u64,
                )
                .ok()?;
            if n == 0 {
                return None;
            }
            count += n;
        }
        Some(bytes)
    }

    fn material(&self) -> Option<Material> {
        let size = self.entry.size as usize;
        if size > MAX_MATERIAL {
            return None;
        }
        let bytes = self.read(0, size)?;
        if self.entry.compressed {
            Material::parse(&unpack_material(&bytes, self.entry.original as usize)?)
        } else {
            Material::parse(&bytes)
        }
    }

    // Older worlds can place materials in a separate archive. Verify a real
    // material reference in the WRP before using its sibling's satellite data.
    fn references_layer(&self, layers: &str) -> Option<bool> {
        let prefix = format!("{layers}p_000-000_");
        let mut end = (self.entry.size as usize).min(MAX_WORLD_SCAN);
        while end >= prefix.len() {
            let start = end.saturating_sub(1024 * 1024);
            let mut chunk = self.read(start, end - start)?;
            chunk.make_ascii_lowercase();
            // Require both string boundaries. A substring in another mod's
            // virtual directory must not qualify the sibling archive.
            if chunk
                .split_inclusive(|&byte| byte == 0)
                .skip(1)
                .any(|path| {
                    path.len() <= MAX_LAYER_REFERENCE
                        && path.starts_with(prefix.as_bytes())
                        && path.ends_with(b".rvmat\0")
                })
            {
                return Some(true);
            }
            if start == 0 {
                break;
            }
            end = start + MAX_LAYER_REFERENCE;
        }
        Some(false)
    }

    // Read just the mip needed for the current zoom. A full-size Altis mosaic
    // would otherwise require several gigabytes even for an overview.
    fn texture(&self, target: f64) -> Option<RgbaImage> {
        if self.entry.compressed {
            return None;
        }
        let header = self.read(0, (self.entry.size as usize).min(512))?;
        let format = match header.get(..2)? {
            [1, 255] => Format::Bc1,
            [5, 255] => Format::Bc3,
            _ => return None,
        };
        let table = find(&header, b"GGATSFFO")? + 8;
        let count = u32_at(&header, table)? as usize / 4;
        if !(1..=16).contains(&count) {
            return None;
        }
        let mut offset = u32_at(&header, table + 4)? as usize;
        let mut size = (u16_at(&header, offset)? & 0x7fff) as usize;
        if !(4..=4096).contains(&size) || !size.is_power_of_two() {
            return None;
        }
        for level in 1..count {
            let next = u32_at(&header, table + 4 + level * 4)? as usize;
            if next == 0 || size <= 4 || (size as f64) < 1.5 * target {
                break;
            }
            offset = next;
            size /= 2;
        }
        let mip_header = self.read(offset, 7)?;
        if usize::from(u16_at(&mip_header, 0)? & 0x7fff) != size
            || usize::from(u16_at(&mip_header, 2)?) != size
        {
            return None;
        }
        let len = (u32_at(&mip_header, 3)? >> 8) as usize;
        let bytes = self.read(offset, 7 + len)?;
        decode_mip(format, &bytes, 2048).ok()
    }
}

fn find(bytes: &[u8], key: &[u8]) -> Option<usize> {
    bytes.windows(key.len()).position(|w| w == key)
}

fn u16_at(bytes: &[u8], offset: usize) -> Option<u16> {
    Some(u16::from_le_bytes(
        bytes.get(offset..offset + 2)?.try_into().ok()?,
    ))
}

fn u32_at(bytes: &[u8], offset: usize) -> Option<u32> {
    Some(u32::from_le_bytes(
        bytes.get(offset..offset + 4)?.try_into().ok()?,
    ))
}

// Arma PBO Cprs uses relative LZSS references and a trailing additive checksum.
fn unpack_material(bytes: &[u8], size: usize) -> Option<Vec<u8>> {
    if !(1..=MAX_MATERIAL).contains(&size) {
        return None;
    }
    let mut out = Vec::with_capacity(size);
    let mut input = bytes.iter().copied();
    while out.len() < size {
        let mask = input.next()?;
        for bit in 0..8 {
            if out.len() == size {
                break;
            }
            let byte = input.next()?;
            if mask & (1 << bit) != 0 {
                out.push(byte);
            } else {
                let info = input.next()?;
                let distance = usize::from(byte) | (usize::from(info & 0xf0) << 4);
                let length = usize::from(info & 15) + 3;
                if distance == 0 || out.len() + length > size {
                    return None;
                }
                for _ in 0..length {
                    out.push(if distance > out.len() {
                        b' '
                    } else {
                        out[out.len() - distance]
                    });
                }
            }
        }
    }
    let checksum: u32 = out.iter().map(|b| u32::from(*b)).sum();
    (input.eq(checksum.to_le_bytes())).then_some(out)
}

struct Material {
    texture: String,
    scale: f64,
    u: f64,
    v: f64,
}

impl Material {
    fn parse(bytes: &[u8]) -> Option<Self> {
        if !bytes.starts_with(b"\0raP") {
            return None;
        }
        let start = find(bytes, b"texture\0")? + 8;
        let path = bytes.get(start..)?.split(|b| *b == 0).next()?;
        if path.len() > MAX_LAYER_REFERENCE {
            return None;
        }
        let mut texture = std::str::from_utf8(path)
            .ok()?
            .trim_start_matches(['\\', '/'])
            .replace('/', "\\")
            .to_ascii_lowercase();
        // Some binarized materials retain the source PNG extension even
        // though the corresponding satellite image was packed as a PAA.
        if texture.ends_with("_lco.png") {
            texture.truncate(texture.len() - 3);
            texture.push_str("paa");
        }
        let coords = bytes.get(find(bytes, b"uvSource\0worldPos\0")?..)?;
        let transform = coords.get(find(coords, b"uvTransform\0")?..)?;
        let vector = |key: &[u8]| -> Option<[f64; 3]> {
            let mut cursor = find(transform, key)? + key.len();
            let mut values = [0.0; 3];
            for v in &mut values {
                let n = u32_at(transform, cursor + 1)?;
                *v = match transform.get(cursor)? {
                    1 => f64::from(f32::from_bits(n)),
                    2 => f64::from(n as i32),
                    _ => return None,
                };
                if !v.is_finite() {
                    return None;
                }
                cursor += 5;
            }
            Some(values)
        };
        let [scale, a, b] = vector(b"aside\0\x03")?;
        let [c, north, d] = vector(b"dir\0\x03")?;
        let [u, v, _] = vector(b"pos\0\x03")?;
        if [a, b, c, d] != [0.0; 4] || north != -scale || !(0.00001..=0.25).contains(&scale) {
            return None;
        }
        Some(Self {
            texture,
            scale,
            u,
            v,
        })
    }
}

#[derive(Debug)]
struct Layout {
    scale: f64,
    border: f64,
    stride: f64,
    count: u32,
}

impl Layout {
    fn new(first: &Material, world_size: f64) -> Option<Self> {
        // Pixel coordinates are U = scale * east + pos.x, V = pos.y - scale * north.
        // Each square includes a duplicated margin on all four sides.
        let border = first.u;
        let scale = first.scale;
        if !(0.0..0.4).contains(&border) || (first.v - border - world_size * scale).abs() > 0.0001 {
            return None;
        }
        let stride = 1.0 - 2.0 * border;
        let count = (world_size * scale / stride - 0.0001).ceil() as u32;
        (1..=MAX_AXIS).contains(&count).then_some(Self {
            scale,
            border,
            stride,
            count,
        })
    }

    fn matches(&self, cell: Cell, material: &Material, world_size: f64) -> bool {
        let u = self.border - self.stride * f64::from(cell.0);
        let v = self.border + self.scale * world_size - self.stride * f64::from(cell.1);
        material.scale == self.scale
            && (material.u - u).abs() < 0.0001
            && (material.v - v).abs() < 0.0001
    }

    fn sample(&self, metres: f64) -> (u32, f64) {
        let coord = metres * self.scale;
        let index = ((coord / self.stride).floor() as u32).min(self.count - 1);
        (index, coord - f64::from(index) * self.stride + self.border)
    }
}

fn material_cell(path: &str) -> Option<Cell> {
    let name = path
        .rsplit('\\')
        .next()?
        .strip_prefix("p_")?
        .strip_suffix(".rvmat")?;
    let (col, row) = name.split_once('-')?;
    let cell = (col.parse().ok()?, row.split('_').next()?.parse().ok()?);
    (cell.0 < MAX_AXIS && cell.1 < MAX_AXIS).then_some(cell)
}

#[derive(Debug)]
pub(crate) struct Satellite {
    size: f64,
    pub(crate) max_zoom: u8,
    layout: Layout,
    cells: HashMap<Cell, Asset>,
}

#[derive(Default)]
struct LayerFiles {
    materials: HashMap<Cell, Asset>,
    images: HashMap<String, Asset>,
}

impl LayerFiles {
    fn add(&mut self, layers: &str, name: String, asset: Asset) {
        if name.starts_with(layers) {
            if let Some(key) = material_cell(&name) {
                self.materials.entry(key).or_insert(asset);
            } else if name.ends_with("_lco.paa") {
                self.images.insert(name, asset);
            }
        } else if name == "a3\\map_data\\tiled_s_co.paa" {
            self.images.insert(name, asset);
        }
    }
}

fn archive_entries(
    archive: &PboLocation,
    remaining: &mut usize,
) -> Option<impl Iterator<Item = (String, Asset)>> {
    let table = read_pbo_table(&archive.path).ok()?;
    *remaining = remaining.checked_sub(table.len())?;
    let file = Arc::new(File::open(&archive.path).ok()?);
    Some(table.into_iter().map(move |(relative, entry)| {
        let name = format!("{}\\{relative}", archive.prefix);
        (
            name,
            Asset {
                file: file.clone(),
                entry,
            },
        )
    }))
}

impl Satellite {
    fn load(files: &MarkerIconService, info: &TerrainInfo) -> Option<Self> {
        let (wrp, archives) = files.terrain_index(info.local_source.as_ref()?)?;
        let size = info.world_size;
        let folder = wrp.rsplit_once('\\')?.0;
        let layers = format!("{folder}\\data\\layers\\");
        let mut sources = LayerFiles::default();
        let mut world = None;
        let mut remaining = 200_000usize;
        let world_dir = format!("{folder}\\");
        for archive in archives.iter().filter(|archive| {
            let prefix = format!("{}\\", archive.prefix);
            world_dir.starts_with(&prefix)
                || prefix.starts_with(&world_dir)
                || (wrp.starts_with("a3\\") && archive.prefix == "a3\\map_data")
        }) {
            for (name, asset) in archive_entries(archive, &mut remaining)? {
                if name == wrp {
                    if world.is_some()
                        || asset.entry.compressed
                        || !world_matches(&asset.read(0, 32)?, size)
                    {
                        return None;
                    }
                    world = Some((archive, asset));
                } else {
                    sources.add(&layers, name, asset);
                }
            }
        }
        let (owner, world) = world?;
        if sources.materials.is_empty() {
            let prefix = format!("{}_textures", folder.strip_suffix("_world")?);
            let layers = format!("{prefix}\\layers\\");
            let sibling = archives.iter().find(|archive| {
                archive.prefix == prefix && archive.path.parent() == owner.path.parent()
            })?;
            if !world.references_layer(&layers)? {
                return None;
            }
            for (name, asset) in archive_entries(sibling, &mut remaining)? {
                sources.add(&layers, name, asset);
            }
        }
        let LayerFiles { materials, images } = sources;
        let layout = Layout::new(&materials.get(&(0, 0))?.material()?, size)?;
        let mut cells = HashMap::new();
        for row in 0..layout.count {
            for col in 0..layout.count {
                let cell = (col, row);
                let material = materials.get(&cell)?.material()?;
                if !layout.matches(cell, &material, size) {
                    return None;
                }
                let asset = images.get(&material.texture)?;
                cells.insert(cell, asset.clone());
            }
        }
        let max_zoom = (size / f64::from(TILE)).log2().ceil().clamp(0.0, 10.0) as u8;
        Some(Self {
            size,
            max_zoom,
            layout,
            cells,
        })
    }

    fn tile(&self, z: u8, x: u32, y: u32) -> Option<Vec<u8>> {
        if z > self.max_zoom || x >= 1 << z || y >= 1 << z {
            return None;
        }
        let step = self.size / f64::from(TILE << z);
        let target = 1.0 / (self.layout.scale * step);
        let samples = |index: u32| -> Vec<_> {
            (0..TILE)
                .map(|p| {
                    self.layout
                        .sample((f64::from(index * TILE + p) + 0.5) * step)
                })
                .collect()
        };
        let columns = samples(x);
        let rows = samples(y);
        let mut output = RgbImage::new(TILE, TILE);
        // Keep only one decompressed source tile at a time, even at zoom zero.
        let mut oy = 0;
        for band in rows.chunk_by(|a, b| a.0 == b.0) {
            let mut ox = 0;
            for strip in columns.chunk_by(|a, b| a.0 == b.0) {
                let texture = self.cells.get(&(strip[0].0, band[0].0))?.texture(target)?;
                let pixel =
                    |uv: f64| ((uv * f64::from(texture.width())) as u32).min(texture.width() - 1);
                for (j, &(_, v)) in band.iter().enumerate() {
                    for (i, &(_, u)) in strip.iter().enumerate() {
                        let [r, g, b, _] = texture.get_pixel(pixel(u), pixel(v)).0;
                        output.put_pixel(ox + i as u32, oy + j as u32, image::Rgb([r, g, b]));
                    }
                }
                ox += strip.len() as u32;
            }
            oy += band.len() as u32;
        }
        let mut bytes = Vec::new();
        PngEncoder::new(&mut bytes)
            .write_image(&output, TILE, TILE, ExtendedColorType::Rgb8)
            .ok()?;
        Some(bytes)
    }
}

fn world_matches(header: &[u8], size: f64) -> bool {
    if !header.starts_with(b"OPRW") {
        return false;
    }
    // Version 24 predates the extra 32-bit field before the grid dimensions.
    let offset = match u32_at(header, 4) {
        Some(24) => 8,
        Some(25..=30) => 12,
        _ => return false,
    };
    let Some(width) = u32_at(header, offset) else {
        return false;
    };
    let Some(cell) = u32_at(header, offset + 16).map(f32::from_bits) else {
        return false;
    };
    size > 0.0
        && u32_at(header, offset + 4) == Some(width)
        && (f64::from(width) * f64::from(cell) - size).abs() < 0.01
}

#[derive(Debug)]
pub(crate) struct LocalTerrain {
    current: Mutex<Option<(TerrainInfo, Option<Arc<Satellite>>)>>,
    workers: Arc<Semaphore>,
}

impl LocalTerrain {
    pub(crate) fn new() -> Self {
        Self {
            current: Mutex::new(None),
            workers: Arc::new(Semaphore::new(3)),
        }
    }

    pub(crate) async fn prepare(
        &self,
        files: &MarkerIconService,
        info: &TerrainInfo,
    ) -> Option<u8> {
        info.local_source.as_ref()?;
        let mut current = self.current.lock().await;
        if let Some((key, map)) = current.as_ref()
            && key == info
        {
            return map.as_ref().map(|m| m.max_zoom);
        }
        let source = info.clone();
        let files = files.clone();
        let map = tokio::task::spawn_blocking(move || Satellite::load(&files, &source))
            .await
            .ok()?
            .map(Arc::new);
        let max_zoom = map.as_ref().map(|m| m.max_zoom);
        *current = Some((info.clone(), map));
        max_zoom
    }

    pub(crate) async fn tile(&self, info: &TerrainInfo, z: u8, x: u32, y: u32) -> Option<Vec<u8>> {
        let map = {
            let current = self.current.lock().await;
            let (key, map) = current.as_ref()?;
            if key != info {
                return None;
            }
            Arc::clone(map.as_ref()?)
        };
        let permit = self.workers.clone().acquire_owned().await.ok()?;
        tokio::task::spawn_blocking(move || {
            let _permit = permit;
            map.tile(z, x, y)
        })
        .await
        .ok()?
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ctab_web_protocol::LocalSource;

    #[test]
    fn trims_shared_texture_margins_and_verifies_northing() {
        let first = Material {
            texture: String::new(),
            scale: 1.0 / 1024.0,
            u: 12.0 / 1024.0,
            v: 12.5 + 12.0 / 1024.0,
        };
        let layout = Layout::new(&first, 12800.0).unwrap();
        assert_eq!(layout.count, 13);
        assert_eq!(layout.sample(0.0), (0, 12.0 / 1024.0));
        assert_eq!(layout.sample(1000.0), (1, 12.0 / 1024.0));
        assert_eq!(layout.sample(12799.0), (12, 811.0 / 1024.0));
        assert!(!layout.matches((1, 0), &first, 12800.0));
        assert!(Layout::new(&first, 12801.0).is_none());
    }

    #[test]
    fn rejects_bad_headers_oversized_and_truncated_data() {
        assert!(!world_matches(b"OPRW", 12800.0));
        assert!(Material::parse(b"\0raPtexture\0").is_none());
        assert!(unpack_material(&[255], MAX_MATERIAL + 1).is_none());
        assert!(unpack_material(&[1, 0, 0], 1).is_none());
        assert_eq!(
            unpack_material(&[1, 65, 1, 0, 4, 1, 0, 0], 4),
            Some(b"AAAA".to_vec())
        );
        assert!(material_cell("p_128-000_a.rvmat").is_none());
    }

    #[test]
    fn validates_grid_dimensions_at_the_offset_for_each_world_version() {
        for (version, offset) in [(24u32, 8), (25, 12), (30, 12)] {
            let mut header = [0u8; 32];
            header[..4].copy_from_slice(b"OPRW");
            header[4..8].copy_from_slice(&version.to_le_bytes());
            header[offset..offset + 4].copy_from_slice(&512u32.to_le_bytes());
            header[offset + 4..offset + 8].copy_from_slice(&512u32.to_le_bytes());
            header[offset + 16..offset + 20].copy_from_slice(&40f32.to_le_bytes());
            assert!(world_matches(&header, 20480.0));
            assert!(!world_matches(&header, 20481.0));
            assert!(!world_matches(&header[..offset + 19], 20480.0));
            header[offset + 4] = 1;
            assert!(!world_matches(&header, 20480.0));
        }
    }

    #[test]
    fn verifies_complete_layer_references_across_chunk_boundaries() {
        use std::io::Write;
        let mut file = tempfile::tempfile().unwrap();
        let mut data = b"OPRW\0extra\\wrong\\layers\\p_000-000_a.rvmat\0".to_vec();
        data.extend_from_slice(b"other\\layers\\p_000-000_a.rvmat.bak\0");
        let boundary = data.len() + 10;
        data.extend_from_slice(b"Snow_Textures\\Layers\\P_000-000_L00.rvmat\0");
        data.resize(boundary + 1024 * 1024, 0);
        file.write_all(&data).unwrap();
        let world = Asset {
            file: Arc::new(file),
            entry: PboEntry {
                offset: 0,
                size: data.len() as u32,
                original: 0,
                compressed: false,
            },
        };
        assert_eq!(
            world.references_layer("snow_textures\\layers\\"),
            Some(true)
        );
        assert_eq!(world.references_layer("wrong\\layers\\"), Some(false));
        assert_eq!(world.references_layer("other\\layers\\"), Some(false));
    }

    #[test]
    #[ignore = "requires installed Arma and AORAKI3"]
    fn renders_installed_aoraki_snow() {
        let files =
            MarkerIconService::new(Some(std::env::var_os("CTAB_ARMA_ROOT").unwrap().into()))
                .unwrap();
        let mut info = TerrainInfo {
            world_name: "usec_aoraki".into(),
            display_name: "Aoraki (Snow)".into(),
            world_size: 20480.0,
            local_source: Some(LocalSource {
                wrp: r"\usec_aoraki_world\usec_aoraki.wrp".into(),
                mod_directory: "@AORAKI3".into(),
                workshop_id: "1270377051".into(),
            }),
            grid: None,
        };
        let map = Satellite::load(&files, &info).expect("Aoraki satellite");
        assert_eq!(map.max_zoom, 7);
        assert_eq!(map.cells.len(), 43 * 43);
        assert_eq!(map.layout.sample(0.0), (0, 16.0 / 512.0));
        assert_eq!(map.layout.sample(480.0), (1, 16.0 / 512.0));
        assert_eq!(map.layout.sample(20479.0), (42, 335.0 / 512.0));
        for (z, x, y) in [(0, 0, 0), (7, 0, 0), (7, 63, 64), (7, 127, 127)] {
            let png = map.tile(z, x, y).expect("Aoraki tile");
            let image = image::load_from_memory(&png).unwrap().to_rgb8();
            assert_eq!(image.dimensions(), (TILE, TILE));
            if z == 0 {
                assert!(image.pixels().any(|pixel| pixel != image.get_pixel(0, 0)));
            }
        }
        info.world_size = 20000.0;
        assert!(Satellite::load(&files, &info).is_none());
        info.world_size = 20480.0;
        let source = info.local_source.as_mut().unwrap();
        source.mod_directory = "@cTab".into();
        source.workshop_id = "871504836".into();
        assert!(Satellite::load(&files, &info).is_none());
    }

    #[test]
    #[ignore = "requires a local Arma installation with Malden"]
    fn renders_installed_malden() {
        let files =
            MarkerIconService::new(Some(std::env::var_os("CTAB_ARMA_ROOT").unwrap().into()))
                .unwrap();
        let mut info = TerrainInfo {
            world_name: "Malden".into(),
            display_name: "Malden 2035".into(),
            world_size: 12800.0,
            local_source: Some(LocalSource {
                wrp: r"\A3\Map_Malden\Malden.wrp".into(),
                mod_directory: "argo".into(),
                workshop_id: "0".into(),
            }),
            grid: None,
        };
        let sat = Satellite::load(&files, &info).expect("Malden satellite");
        for (z, x, y) in [(0, 0, 0), (6, 32, 31), (6, 63, 63)] {
            let png = sat.tile(z, x, y).expect("local tile");
            let image = image::load_from_memory(&png).unwrap();
            assert_eq!(image.width(), 256);
        }
        assert!(sat.tile(0, 1, 0).is_none());
        assert!(sat.tile(250, 0, 0).is_none());
        info.world_size = 8192.0;
        assert!(Satellite::load(&files, &info).is_none());
    }

    #[test]
    #[ignore = "requires installed CUP Terrains Core and CWA"]
    fn renders_cwa_worlds_from_the_wrp_owner() {
        let files =
            MarkerIconService::new(Some(std::env::var_os("CTAB_ARMA_ROOT").unwrap().into()))
                .unwrap();
        for (world, filename) in [
            ("abel", "abel"),
            ("cain", "cain"),
            ("eden", "eden"),
            ("intro", "desert_island"),
            ("noe", "noe"),
        ] {
            let wrp = format!(r"CUP\Terrains\cup_terrains_maps_{world}\{filename}.wrp");
            let mut info = TerrainInfo {
                world_name: world.into(),
                display_name: world.into(),
                world_size: 12800.0,
                local_source: Some(LocalSource {
                    wrp,
                    mod_directory: "@CUP Terrains - CWA".into(),
                    workshop_id: "853743366".into(),
                }),
                grid: None,
            };
            let map = Satellite::load(&files, &info).unwrap_or_else(|| panic!("missing {world}"));
            for (z, x, y) in [(0, 0, 0), (6, 39, 13)] {
                let tile = map
                    .tile(z, x, y)
                    .unwrap_or_else(|| panic!("missing {world} {z}/{x}/{y}"));
                assert_eq!(image::load_from_memory(&tile).unwrap().width(), TILE);
            }
            if world == "abel" {
                // In the reported session CfgWorlds came from Core. Its archive
                // cannot supply these pixels. Never accept unrelated mod folders.
                let source = info.local_source.as_mut().unwrap();
                source.mod_directory = "@CUP Terrains - Core".into();
                source.workshop_id = "583496184".into();
                assert!(Satellite::load(&files, &info).is_none());
            }
        }
    }

    #[test]
    #[ignore = "requires installed Arma, 3AS terrains, Legion terrains, CUP and G.O.S workshop maps"]
    fn renders_installed_worlds() {
        let files =
            MarkerIconService::new(Some(std::env::var_os("CTAB_ARMA_ROOT").unwrap().into()))
                .unwrap();
        let mut errors = Vec::new();
        for (wrp, id, world_size) in [
            (r"a3\map_stratis\stratis.wrp", "0", 8192.0),
            (r"a3\map_altis\altis.wrp", "0", 30720.0),
            (r"3AS\map_Rugosa\Rugosa.wrp", "2215872933", 10240.0),
            (r"3AS\map_sullust\3AS_sullust.wrp", "2215872933", 5120.0),
            (r"3as\map_tatooine\3as_tatooine.wrp", "2215872933", 15360.0),
            (
                r"lsb_terrain_geonosis\lsb_terrain_geonosis.wrp",
                "2320596778",
                12288.0,
            ),
            (
                r"lsb_terrain_mimban\lsb_terrain_mimban.wrp",
                "2320596778",
                8192.0,
            ),
            (r"ca\chernarus\chernarus.wrp", "583544987", 15360.0),
            (r"go_map_fjord\go_map_fjord.wrp", "2917444360", 14336.0),
        ] {
            let info = TerrainInfo {
                world_name: "Test".into(),
                display_name: "Test".into(),
                world_size,
                local_source: Some(LocalSource {
                    wrp: wrp.into(),
                    mod_directory: "@Terrain".into(),
                    workshop_id: id.into(),
                }),
                grid: None,
            };
            if let Some(map) = Satellite::load(&files, &info) {
                if map.tile(0, 0, 0).is_none() || map.tile(map.max_zoom, 3, 3).is_none() {
                    errors.push((wrp, "pixels"));
                }
            } else {
                errors.push((wrp, "metadata"));
            }
        }
        assert!(errors.is_empty(), "{errors:?}");
    }
}
