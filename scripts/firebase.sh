#!/bin/sh
# Runs the Firebase CLI with Java 21+ (the emulators need it), for this project only.
JAVA_HOME="$(/usr/libexec/java_home -v 21+ 2>/dev/null)" || { echo "Firebase emulators need Java 21 or newer." >&2; exit 1; }
export JAVA_HOME PATH="$JAVA_HOME/bin:$PATH"
exec firebase --project demo-academy-world "$@"
