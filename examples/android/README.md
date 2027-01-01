# plaidgrid on Android: an example app

133 invented invoices as cards on a phone and as a table on a tablet, from memory or from a stand-in server (the button at the top switches). The rows in memory can be edited: press a pencil. In the table the number stays in place while the rest scrolls sideways, and "Simpan Excel" saves the invoices as an Excel file. Open this folder in Android Studio and press Run, or with a phone or emulator connected:

```sh
cd examples/android
./gradlew installDebug
```

It takes plaidgrid from this repository with `includeBuild`, the way an app of your own can. See [`packages/kotlin`](../../packages/kotlin/README.md).
