/* Resolve the mounted WRP owner once. A compatibility addon can supply
   CfgWorlds without containing the terrain, as with CUP Core and CWA. */
params [["_worldConfig", configNull, [configNull]]];

private _wrp = getText (_worldConfig >> "worldName");
if (_wrp isEqualTo "" || { count _wrp > 512 }) exitWith { createHashMap };

private _source = configSourceMod (_worldConfig >> "worldName");
if (_source isEqualTo "") then { _source = configSourceMod _worldConfig; };
private _method = "config";
private _path = (toLower _wrp splitString "\/") joinString "\";

// Base worlds already use the native A3 archive index.
if ((_path find "a3\") isEqualTo 0) then {
    _method = "base";
} else {
    private _loadedMods = getLoadedModsInfo;
    private _bestLength = 0;
    {
        private _modIndex = _x param [3, -1, [0]];
        if (_modIndex >= 0 && { _modIndex < count _loadedMods }) then {
            private _prefix = _x select 0;
            private _folder = ((toLower _prefix splitString "\/") joinString "\") + "\";
            if (count _folder > _bestLength && { (_path find _folder) isEqualTo 0 }) then {
                private _files = addonFiles [_prefix, ".wrp"];
                private _match = _files findIf {
                    ((toLower _x splitString "\/") joinString "\") isEqualTo _path
                };
                private _directory = (_loadedMods select _modIndex) param [1, "", [""]];
                if (_match >= 0 && { _directory isNotEqualTo "" } && { count _directory <= 128 }) then {
                    _source = _directory;
                    _bestLength = count _folder;
                    _method = "archive";
                };
            };
        };
    } forEach allAddonsInfo;
};

if (count _source > 128) exitWith { createHashMap };
private _mods = missionNamespace getVariable ["CTabWeb_loadedModLookup", createHashMap];
private _identity = _mods getOrDefault [toLower _source, ["0", ""]];
private _workshopId = _identity param [0, "0", [""]];
diag_log format [
    "[cTab Web Companion] Terrain source (world=%1, method=%2, workshop=%3).",
    worldName, _method, _workshopId
];

createHashMapFromArray [
    ["wrp", _wrp], ["mod_directory", _source], ["workshop_id", _workshopId]
]
