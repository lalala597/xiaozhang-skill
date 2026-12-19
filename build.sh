#!/bin/bash
set -eu
cd "$(dirname "$0")"
bt="$BUILD_TOOLS"
jar="$ANDROID_JAR"
build="$(mktemp -d)"
trap 'rm -rf "$build"' EXIT
mkdir -p "$build/classes" "$build/assets" downloads
cp board.js board.css desk.js style.css ink.js NOTICES.txt android/assets/* "$build/assets/"
"$bt/aapt2" compile --dir android/res -o "$build/res.zip"
"$bt/aapt2" link -o "$build/app.zip" -I "$jar" -A "$build/assets" --manifest android/AndroidManifest.xml "$build/res.zip"
javac -source 8 -target 8 -Xlint:-options -encoding UTF-8 -bootclasspath "$jar:$bt/core-lambda-stubs.jar" -d "$build/classes" android/src/*.java
(cd "$build/classes" && "$JAVA_HOME/bin/jar" cf ../all.jar .)
java -cp "$bt/lib/d8.jar" com.android.tools.r8.D8 --lib "$jar" --min-api 28 --output "$build" "$build/all.jar"
(cd "$build" && zip -q app.zip classes.dex)
"$bt/zipalign" -f 4 "$build/app.zip" "$build/aligned.apk"
output=downloads/Xiaozhang-Studio.apk
"$bt/apksigner" sign --ks "$KEYSTORE" --ks-pass "file:$PASSFILE" --v4-signing-enabled false --out "$output" "$build/aligned.apk"
"$bt/apksigner" verify --verbose "$output"
