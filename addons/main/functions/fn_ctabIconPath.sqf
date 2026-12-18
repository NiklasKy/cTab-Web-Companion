/* Tag cTab textures with the loaded provider so the companion can resolve its PBO. */
params [["_path", "", [""]], ["_edition", "", [""]]];
if (_path isEqualTo "" || { count _path > 512 }) exitWith { "" };

// BFT position updates collect the same small set of icons many times per second.
private _cache = missionNamespace getVariable ["CTabWeb_ctabIconPaths", createHashMap];
private _key = _edition + "|" + _path;
private _cached = _cache getOrDefault [_key, ""];
if (_cached isNotEqualTo "") exitWith { _cached };

private _result = _path;
private _root = (_path splitString "\/") param [0, ""];
if (toLower _root isNotEqualTo "a3") then {
    private _patchName = ["cTab", "solar_60th_equipment_cTab"] select (_edition isEqualTo "solar_60th");
    private _sourceMod = configSourceMod (configFile >> "CfgPatches" >> _patchName);
    if (_sourceMod isNotEqualTo "" && { count _sourceMod <= 128 }) then {
        private _modLookup = missionNamespace getVariable ["CTabWeb_loadedModLookup", createHashMap];
        private _modIdentity = _modLookup getOrDefault [toLower _sourceMod, ["0", ""]];
        private _descriptor = toJSON [
            "ctab_mod_icon_v1",
            _sourceMod,
            _modIdentity param [0, "0", [""]],
            _modIdentity param [1, "", [""]],
            _path
        ];
        if (count _descriptor <= 512) then { _result = _descriptor; };
    };
};
if (count _cache < 512) then { _cache set [_key, _result]; };
_result
