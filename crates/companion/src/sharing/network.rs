use super::Adapter;
use if_addrs::IfAddr;
use std::collections::HashSet;
use std::net::Ipv4Addr;
use windows::Win32::Networking::NetworkListManager::{
    INetworkListManager, NLM_NETWORK_CATEGORY_PRIVATE, NetworkListManager,
};
use windows::Win32::System::Com::{
    CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize,
};

impl Adapter {
    pub(super) fn allows(&self, peer: Ipv4Addr) -> bool {
        #[cfg(test)]
        if self.ip.is_loopback() {
            return peer == self.ip;
        }
        let mask = u32::from(self.mask);
        self.private
            && self.ip.is_private()
            && peer.is_private()
            && mask != 0
            && (u32::from(self.ip) & mask) == (u32::from(peer) & mask)
    }
}

// Use the Windows profile associated with this specific interface. An RFC 1918
// address by itself is insufficient, for example on public Wi-Fi.
fn private_profiles() -> windows::core::Result<HashSet<String>> {
    struct Apartment;
    impl Drop for Apartment {
        fn drop(&mut self) {
            // SAFETY: constructed only after successful initialization on this thread.
            unsafe { CoUninitialize() };
        }
    }
    // SAFETY: all COM interfaces stay on this blocking worker and are released
    // before the apartment guard. The enumerator fills one owned slot at a time.
    unsafe {
        CoInitializeEx(None, COINIT_MULTITHREADED).ok()?;
        let _apartment = Apartment;
        let manager: INetworkListManager = CoCreateInstance(&NetworkListManager, None, CLSCTX_ALL)?;
        let connections = manager.GetNetworkConnections()?;
        let mut private = HashSet::new();
        let mut other = HashSet::new();
        loop {
            let mut item = [None];
            connections.Next(&mut item, None)?;
            let [Some(connection)] = item else { break };
            let id = format!("{:?}", connection.GetAdapterId()?).to_ascii_lowercase();
            if connection.GetNetwork()?.GetCategory()? == NLM_NETWORK_CATEGORY_PRIVATE {
                private.insert(id);
            } else {
                other.insert(id);
            }
        }
        private.retain(|id| !other.contains(id));
        Ok(private)
    }
}

fn enumerate() -> Vec<Adapter> {
    let profiles = private_profiles().unwrap_or_default();
    let mut result = Vec::new();
    for interface in if_addrs::get_if_addrs().unwrap_or_default() {
        if !interface.is_oper_up() || interface.is_p2p() {
            continue;
        }
        let IfAddr::V4(addr) = interface.addr else {
            continue;
        };
        if !addr.ip.is_private() || !(1..=30).contains(&addr.prefixlen) {
            continue;
        }
        let id = interface
            .adapter_name
            .trim_matches(['{', '}'])
            .to_ascii_lowercase();
        result.push(Adapter {
            private: profiles.contains(&id),
            name: interface.name,
            ip: addr.ip,
            mask: addr.netmask,
            id,
        });
    }
    result.sort_by_key(|a| (!a.private, a.ip));
    result
}

pub(super) async fn adapters() -> Vec<Adapter> {
    #[cfg(test)]
    {
        vec![Adapter {
            name: "Test LAN".into(),
            id: "test".into(),
            ip: Ipv4Addr::LOCALHOST,
            mask: Ipv4Addr::new(255, 0, 0, 0),
            private: true,
        }]
    }
    #[cfg(not(test))]
    tokio::task::spawn_blocking(enumerate)
        .await
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn actual_windows_adapters_are_never_wildcards() {
        for adapter in enumerate() {
            assert!(adapter.ip.is_private());
            assert!(!adapter.allows(Ipv4Addr::LOCALHOST));
            assert!(!adapter.allows(Ipv4Addr::UNSPECIFIED));
        }
    }

    #[test]
    fn only_peers_on_the_selected_private_subnet_are_allowed() {
        let mut net = Adapter {
            name: "LAN".into(),
            id: "a".into(),
            ip: Ipv4Addr::new(192, 168, 4, 125),
            mask: Ipv4Addr::new(255, 255, 255, 128),
            private: true,
        };
        assert!(net.allows(Ipv4Addr::new(192, 168, 4, 126)));
        assert!(!net.allows(Ipv4Addr::new(192, 168, 4, 129)));
        assert!(!net.allows(Ipv4Addr::new(10, 0, 4, 127)));
        net.private = false;
        assert!(!net.allows(Ipv4Addr::new(192, 168, 4, 126)));
    }
}
