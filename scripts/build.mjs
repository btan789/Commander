// Builds dist/Commander.app. Run on a Mac: macOS won't open the app until it has been signed there.
import { packager } from '@electron/packager';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

if (process.platform !== 'darwin') {
  console.error('Run this on a Mac.');
  process.exit(1);
}
const [dir] = await packager({
  dir: '.', out: 'dist', overwrite: true, platform: 'darwin', arch: process.env.ARCH || process.arch,
  name: 'Commander', appBundleId: 'app.commander.mac', icon: 'assets/icon.icns', appCategoryType: 'public.app-category.productivity',
  ignore: [/^\/(dist|test|scripts|assets|\.github|\.git)($|\/)/, /^\/README/],
  extendInfo: {
    NSAppleEventsUsageDescription: 'Commander reads your inbox from Mail, sends messages you write, and controls the Dock, the menu bar, music and power.',
    NSBluetoothAlwaysUsageDescription: 'Commander turns Bluetooth on and off when you press its switch.',
    NSCalendarsUsageDescription: 'Commander shows your day from Calendar.',
    NSCalendarsFullAccessUsageDescription: 'Commander shows your day from Calendar.',
    NSContactsUsageDescription: 'Commander shows names instead of phone numbers.',
  },
});
const app = path.join(dir, 'Commander.app');
execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
execFileSync('ditto', [app, 'dist/Commander.app']);
execFileSync('ditto', ['-c', '-k', '--keepParent', 'dist/Commander.app', 'dist/Commander.zip']);
console.log('Built dist/Commander.app. Drag it to Applications, then open it.');
