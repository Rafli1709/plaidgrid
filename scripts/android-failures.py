"""Names the tests that failed on the emulator, from the report files Gradle leaves: python3 -I scripts/android-failures.py FOLDER"""
import pathlib
import sys
import xml.etree.ElementTree as ET

ran = 0
for file in pathlib.Path(sys.argv[1]).rglob("TEST-*.xml"):
    for case in ET.parse(file).iter("testcase"):
        ran += 1
        for failure in case.findall("failure"):
            print(f"{case.get('classname')}.{case.get('name')}\n    " + "\n    ".join((failure.text or "").splitlines()[:14]))
print(f"{ran} tests ran")
