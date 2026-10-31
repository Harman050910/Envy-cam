"""Hand-rolled APK builder (no Gradle): javac -> d8 -> aapt2 -> zipalign -> apksigner.

Prereqs (installed by earlier setup steps):
  .tools/jdk17/<jdk>            Java 17 (javac, keytool)
  .tools/android-sdk/           cmdline-tools + platforms/android-34 + build-tools/34.0.0

Inputs:
  android/<app>/AndroidManifest.xml + java/.../MainActivity.java
  public/downloads/envy-<camera|viewer>.html  (bundled as the app UI)

Outputs:
  public/downloads/EnvyCamera.apk
  public/downloads/EnvyViewer.apk   (signed, installable)
"""
import os
import pathlib, shutil, subprocess, sys, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
TOOLS = ROOT / ".tools"
PUB = ROOT / "public" / "downloads"

jdk_dirs = sorted((TOOLS / "jdk17").glob("jdk*"))
if not jdk_dirs:
    sys.exit("JDK not found at .tools/jdk17 — run scripts/fetch-jdk.ps1 first")
JAVA_HOME = jdk_dirs[0]
SDK = pathlib.Path(os.environ.get("ANDROID_SDK", str(TOOLS / "android-sdk")))
BT = SDK / "build-tools" / "34.0.0"
PLATFORM = SDK / "platforms" / "android-34" / "android.jar"
for p in (BT / "aapt2.exe", BT / "d8.bat", BT / "zipalign.exe", BT / "apksigner.bat", PLATFORM):
    if not p.exists():
        sys.exit(f"Missing {p} — SDK packages not fully installed yet")

env = dict(os.environ)
env["JAVA_HOME"] = str(JAVA_HOME)
env["PATH"] = str(JAVA_HOME / "bin") + os.pathsep + env.get("PATH", "")

APPS = {
    "camera": ("EnvyCamera.apk", "envy-camera.html"),
    "viewer": ("EnvyViewer.apk", "envy-viewer.html"),
}

# One debug key for both apps (fine for sideloading; use a release key for Play).
KS = TOOLS / "apk" / "envy-debug.keystore"
KS.parent.mkdir(parents=True, exist_ok=True)
if not KS.exists():
    subprocess.run([str(JAVA_HOME / "bin" / "keytool.exe"), "-genkeypair",
                    "-keystore", str(KS), "-alias", "envy",
                    "-storepass", "android", "-keypass", "android",
                    "-dname", "CN=Envy Cam", "-keyalg", "RSA", "-validity", "10950"],
                   check=True, env=env)

def run(*args):
    print("+", " ".join(str(a) for a in args), flush=True)
    subprocess.run([str(a) for a in args], check=True, env=env)

for app, (apk_name, html_name) in APPS.items():
    src = ROOT / "android" / app
    work = TOOLS / "apk" / app
    if work.exists():
        shutil.rmtree(work)
    (work / "assets" / "www").mkdir(parents=True)
    (work / "classes").mkdir(parents=True)
    shutil.copy(PUB / html_name, work / "assets" / "www" / "app.html")

    # 1. Link resources -> base APK (no compiled res needed; manifest + assets only)
    run(BT / "aapt2.exe", "link", "-o", work / "base.apk",
        "-I", PLATFORM,
        "--manifest", src / "AndroidManifest.xml",
        "--min-sdk-version", "24", "--target-sdk-version", "34",
        "-A", work / "assets")

    # 2. Compile the WebView activity
    java_files = list((src / "java").rglob("*.java"))
    run(JAVA_HOME / "bin" / "javac.exe", "-classpath", PLATFORM,
        "-d", work / "classes", *[str(f) for f in java_files])

    # 3. DEX it
    classes = list((work / "classes").rglob("*.class"))
    run(BT / "d8.bat", "--min-api", "24", "--lib", PLATFORM,
        "--output", work, *[str(f) for f in classes])

    # 4. Stuff classes.dex into the APK
    with zipfile.ZipFile(work / "base.apk", "a") as z:
        z.write(work / "classes.dex", "classes.dex")

    # 5. Align + sign
    run(BT / "zipalign.exe", "-f", "4", work / "base.apk", work / "aligned.apk")
    out = PUB / apk_name
    run(BT / "apksigner.bat", "sign", "--ks", KS,
        "--ks-pass", "pass:android", "--key-pass", "pass:android",
        "--out", out, work / "aligned.apk")
    print(f"{apk_name}: {out.stat().st_size/1024/1024:.2f} MB", flush=True)

print("APKs ready in public/downloads/")
