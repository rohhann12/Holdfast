# dmgbuild settings; values come from build-dmg.sh.
app = defines["app"]
files = [app]
symlinks = {"Applications": "/Applications"}
background = defines["background"]
format = "UDZO"
filesystem = "HFS+"
window_rect = ((240, 240), (640, 436))
default_view = "icon-view"
icon_size = 128
text_size = 13
icon_locations = {"Holdfast.app": (170, 200), "Applications": (470, 200)}
