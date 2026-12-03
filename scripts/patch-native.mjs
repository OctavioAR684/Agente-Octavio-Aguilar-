// Ajustes que Capacitor no hace solo. Uso: node scripts/patch-native.mjs android|ios
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
const target = process.argv[2];
const version = JSON.parse(await readFile("package.json", "utf8")).version;
const build = process.env.GITHUB_RUN_NUMBER || "1";
const edit = async (path, fn) => { const s = await readFile(path, "utf8"); const t = fn(s); if (t !== s) { await writeFile(path, t); console.log("Ajustado:", path); } };

if (target === "android") {
  await edit("android/app/build.gradle", s => s.replace(/versionCode \d+/, `versionCode ${build}`).replace(/versionName "[^"]*"/, `versionName "${version}"`));
  // Lector de códigos de barras de Google (se descarga con la app)
  await edit("android/app/src/main/AndroidManifest.xml", s => {
    if (s.includes("com.google.mlkit.vision.DEPENDENCIES")) return s;
    const i = s.indexOf("<application"), j = s.indexOf(">", i);
    return s.slice(0, j + 1) + '\n        <meta-data android:name="com.google.mlkit.vision.DEPENDENCIES" android:value="barcode_ui" />' + s.slice(j + 1);
  });
}

if (target === "ios") {
  const plist = "ios/App/App/Info.plist";
  await edit(plist, s => {
    const add = (k, v) => (s.includes(`<key>${k}</key>`) ? s : s.replace(/<\/dict>\s*<\/plist>\s*$/, `\t<key>${k}</key>\n\t${v}\n</dict>\n</plist>\n`));
    s = add("NSCameraUsageDescription", "<string>Usamos la cámara solo para leer el código de barras del producto que quieres comparar.</string>");
    s = add("ITSAppUsesNonExemptEncryption", "<false/>");
    s = s.replace(/<key>CFBundleShortVersionString<\/key>\s*<string>[^<]*<\/string>/, `<key>CFBundleShortVersionString</key>\n\t<string>${version}</string>`);
    s = s.replace(/<key>CFBundleVersion<\/key>\s*<string>[^<]*<\/string>/, `<key>CFBundleVersion</key>\n\t<string>${build}</string>`);
    return s;
  });
  // ML Kit pide iOS 15.5 o más; solo iPhone (así no se piden capturas de iPad)
  if (existsSync("ios/App/Podfile")) await edit("ios/App/Podfile", s => s.replace(/platform :ios, '[\d.]+'/, "platform :ios, '15.5'"));
  await edit("ios/App/App.xcodeproj/project.pbxproj", s => s
    .replace(/IPHONEOS_DEPLOYMENT_TARGET = [\d.]+;/g, "IPHONEOS_DEPLOYMENT_TARGET = 15.5;")
    .replace(/TARGETED_DEVICE_FAMILY = "1,2";/g, "TARGETED_DEVICE_FAMILY = 1;")
    .replace(/CURRENT_PROJECT_VERSION = \d+;/g, `CURRENT_PROJECT_VERSION = ${build};`)
    .replace(/MARKETING_VERSION = [\d.]+;/g, `MARKETING_VERSION = ${version};`));
}
