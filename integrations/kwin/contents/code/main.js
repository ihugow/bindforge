// Plasma 6 focus bridge. Loaded temporarily by the daemon; never remaps input.
// No window titles, executable paths, keystrokes, or app IDs in logs.
// resourceName is the program name KWin already holds for the window (for
// example "java"); it tells apart windows that share one application ID.
function publishFocus(window) {
    var desktopFile = window ? String(window.desktopFileName || "") : "";
    var resourceClass = window ? String(window.resourceClass || "") : "";
    var pid = window ? Number(window.pid) : 0;
    var processId = isFinite(pid) && pid > 0 && Math.floor(pid) === pid && pid <= 4294967295 ? String(pid) : "0";
    var resourceName = window ? String(window.resourceName || "") : "";
    callDBus("org.bindforge.Daemon", "/org/bindforge/Daemon",
        "org.bindforge.Daemon.Focus1", "FocusChangedWithDetails", desktopFile, resourceClass, processId, resourceName);
}
workspace.windowActivated.connect(publishFocus);
publishFocus(workspace.activeWindow);
