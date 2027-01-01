"""Uses the example app on a running emulator as a person would, with the phone's own keyboard, and takes pictures:
python3 -I scripts/android-example.py FOLDER_FOR_PICTURES. It ends with an error when something it looks for never shows."""
import os
import pathlib
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

ADB = os.environ["ANDROID_HOME"] + "/platform-tools/adb"
APP = "io.github.rafli1709.plaidgrid.example"
pictures = pathlib.Path(sys.argv[1])
pictures.mkdir(parents=True, exist_ok=True)


def adb(*args: str) -> bytes:
    return subprocess.run([ADB, *args], check=True, capture_output=True, timeout=60).stdout


def edges(node: dict[str, str]) -> list[int]:
    return [int(n) for n in re.findall(r"\d+", node["bounds"])]


def middle(node: dict[str, str]) -> tuple[int, int]:
    left, top, right, bottom = edges(node)
    return (left + right) // 2, (top + bottom) // 2


def press(node: dict[str, str]) -> None:
    x, y = middle(node)
    adb("shell", "input", "tap", str(x), str(y))


def nodes() -> list[dict[str, str]]:
    for _ in range(10):
        text = adb("exec-out", "uiautomator", "dump", "/dev/tty").decode(errors="replace")
        if "<hierarchy" in text:
            found = [n.attrib for n in ET.fromstring(text[text.index("<hierarchy"): text.rindex(">") + 1]).iter("node")]
            if not any("System UI isn't responding" in (n.get("text") or "") for n in found):
                return found
            # A slow emulator right after it started, not the app: "Wait".
            press(next(n for n in found if n.get("text") == "Wait"))
        time.sleep(1)
    raise SystemExit("the screen cannot be read")


def words() -> list[str]:
    return [t for n in nodes() if (t := n.get("text") or n.get("content-desc"))]


def find(pattern: str, scroll: bool = True) -> tuple[int, int]:
    """The middle of what says this, a regular expression, scrolling down to it if need be."""
    for turn in range(12 if scroll else 40):
        for n in nodes():
            if re.search(pattern, n.get("text") or "") or re.search(pattern, n.get("content-desc") or ""):
                return middle(n)
        if scroll and turn > 1:
            adb("shell", "input", "swipe", "500", "1500", "500", "900", "400")
        time.sleep(1)
    picture("lost")
    raise SystemExit(f"nothing on the screen says {pattern!r}, only {words()}")


def tap(pattern: str, scroll: bool = True) -> None:
    x, y = find(pattern, scroll)
    adb("shell", "input", "tap", str(x), str(y))
    time.sleep(1.5)


def on(pattern: str) -> bool:
    """Whether the button with this name is on. Android says so on the node around the one with the name."""
    x, y = find(pattern, scroll=False)
    for n in nodes():
        left, top, right, bottom = edges(n)
        if n.get("checked") == "true" and left <= x <= right and top <= y <= bottom:
            return True
    return False


def write(text: str) -> None:
    adb("shell", "input", "text", text.replace(" ", "%s"))
    time.sleep(1)


def keyboard(shown: bool) -> None:
    if (b"mInputShown=true" in adb("shell", "dumpsys", "input_method")) != shown:
        picture("keyboard")
        raise SystemExit(f"the keyboard should be {'there' if shown else 'gone'}")


def picture(name: str) -> None:
    (pictures / f"{name}.png").write_bytes(adb("exec-out", "screencap", "-p"))
    print(name, words(), flush=True)


adb("shell", "am", "start", "-W", "-n", f"{APP}/.MainActivity")
find("Selengkapnya", scroll=False)
keyboard(False)
picture("1-start")
tap("^Cari$", scroll=False)
write("mandiri")
keyboard(True)
adb("shell", "input", "keyevent", "ENTER")
time.sleep(2)
keyboard(False)
find("Toko Mandiri", scroll=False)
if any("Kopi Losari" in (n.get("text") or "") for n in nodes()):
    raise SystemExit("the search left rows it should not")
picture("2-search")
tap("^Filter", scroll=False)
keyboard(False)
picture("3-filter")
tap("Terlambat", scroll=False)
tap("^Terapkan", scroll=False)
time.sleep(2)
picture("4-filtered")
if any(n.get("text") in ("Draf", "Terkirim", "Lunas") for n in nodes()):
    raise SystemExit("the filter left rows it should not")
find("Toko Mandiri", scroll=False)
tap("^Ubah Toko Mandiri$", scroll=False)
keyboard(False)
picture("5-edit")
tap("^Toko Mandiri$", scroll=False)
keyboard(True)
adb("shell", "input", "keyevent", "MOVE_END")
write(" Jaya")
adb("shell", "input", "keyevent", "ENTER")
time.sleep(2)
keyboard(False)
find("^Ubah Toko Mandiri Jaya$", scroll=False)
picture("6-edited")
tap("^Kolom$", scroll=False)
tap("^Sematkan Jatuh tempo$", scroll=False)
if [on(f"^Sematkan {title}$") for title in ("Nomor", "Jatuh tempo", "Klien")] != [True, True, False]:
    raise SystemExit("the pins of the number, from the definition, and of the due date should be on, and no other")
picture("7-pinned")
tap("^Selesai$", scroll=False)
# Turned sideways the phone has room for a table: the pinned columns stay while the others scroll.
adb("shell", "settings", "put", "system", "accelerometer_rotation", "0")
adb("shell", "settings", "put", "system", "user_rotation", "1")
number, status = find("^INV-", scroll=False), find("^Status$", scroll=False)
adb("shell", "input", "swipe", str(status[0]), str(status[1]), str(status[0] - 300), str(status[1]), "400")
time.sleep(1)
picture("8-table")
if find("^INV-", scroll=False) != number or find("^Status$", scroll=False)[0] >= status[0]:
    raise SystemExit("the number should stay and the status should scroll")
adb("shell", "settings", "put", "system", "user_rotation", "0")
print("the example works")
