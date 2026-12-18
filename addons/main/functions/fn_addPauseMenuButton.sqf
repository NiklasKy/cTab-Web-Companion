/* Adds a standalone cWEB action outside the expanding pause-menu list. */
disableSerialization;
params [["_display", displayNull, [displayNull]]];

if (isNull _display || { !(missionNamespace getVariable ["CTabWeb_running", false]) }) exitWith {
    controlNull
};

private _idc = 891000;
private _button = _display displayCtrl _idc;
if (!isNull _button) exitWith { _button };
private _continue = _display displayCtrl 2;
if (isNull _continue) exitWith { controlNull };

_button = _display ctrlCreate ["RscButtonMenu", _idc];
_button ctrlSetText "OPEN cWEB";
_button ctrlSetTooltip "Reopen cTab Web Companion in the default browser";

/* Match the menu's UI scale, but anchor to the screen instead of animated rows. */
private _referencePosition = ctrlPosition _continue;
private _width = (_referencePosition select 2) * 0.6;
private _height = _referencePosition select 3;
private _marginX = (_referencePosition select 2) / 15;
_button ctrlSetPosition [
    safeZoneX + safeZoneW - _width - _marginX,
    safeZoneY + _height,
    _width,
    _height
];
_button ctrlCommit 0;
_button ctrlAddEventHandler ["ButtonClick", {
    call CTabWeb_fnc_openBrowser;
}];

_button
