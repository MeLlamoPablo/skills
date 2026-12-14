"""Example: makes the instrumented copy of an imaginary spec, specs/booking.spec.ts.

    python3 instrument.py specs/booking.spec.ts specs/zz-demo-motion.spec.ts

Write one of these per story. Every replacement asserts that it matched, so a change in the spec
fails here instead of recording the wrong thing. The spec itself is never edited.
"""
import re
import sys

s = open(sys.argv[1]).read()


def rep(a, b):
    global s
    assert a in s, f"not found in the spec: {a!r}"
    s = s.replace(a, b, 1)


# The recorder holds each first passing check after an action, so a viewer can look at the result:
# wrap the spec's own expect (here it comes from the project's fixtures)
rep("import { expect, test } from '../fixtures';",
    "import { expect as baseExpect, test } from '../fixtures';\n"
    "import { humanExpect, installHuman, mark, record, setHuman } from '../zz-demo-recorder';\n"
    "const expect = humanExpect(baseExpect);")
# The human pace and the pauses to look make the story ~3x longer
rep("test.setTimeout(60_000);", "test.setTimeout(600_000);")
# Laptop pages at 1440x900 (the laptop frame's shape), sharp when zoomed
rep("test('a patient books a Saturday slot', async ({ page, browser }) => {",
    "test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });\n"
    "test('a patient books a Saturday slot', async ({ page, browser }) => {\n"
    "  installHuman(page.locator('body'));\n"
    "  await record(page, 'reception');")
# A mark before each step, to find it in the log when writing the plan
s = re.sub(r"await test\.step\('([^']+)'", lambda m: f"mark({m.group(1)!r}); await test.step({m.group(1)!r}", s)
# Logging in is setup no one needs to watch: a person's pace from the first screen that matters
rep("    await login(page, users.reception);", "    await login(page, users.reception);\n    setHuman(true);")
# The repeated slot forms: filmed at a person's pace like the rest, played faster by the plan
rep("    for (const hour of hours) {", "    mark('repetitive-start');\n    for (const hour of hours) {")
# Every page to film, popups included
rep("  const phone = await browser.newPage(devices['Pixel 7']);",
    "  const phone = await (await browser.newContext(devices['Pixel 7'])).newPage();\n"
    "  await record(phone, 'patient');\n"
    "  phone.context().on('page', (popup) => void record(popup, 'patient-popup'));")
rep("  const doctor = await newComputerPage(browser);\n  await login(doctor, users.doctor);",
    "  const doctor = await newComputerPage(browser);\n  await record(doctor, 'doctor');\n"
    "  await login(doctor, users.doctor);")
# A step that ends without a check: give the viewer time to look
rep("    await doctor.getByRole('link', { name: 'Saturday' }).click();",
    "    await doctor.getByRole('link', { name: 'Saturday' }).click();\n    await doctor.waitForTimeout(2000);")
# Clean-up is not part of the story
rep("  } finally {\n", "  } finally {\n    setHuman(false);\n    mark('end');\n")

open(sys.argv[2], "w").write(s)
