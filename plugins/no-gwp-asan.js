// Android samples some app launches with GWP-ASan. On the test phone its own stack
// recorder crashed while walking one of the JavaScript engine's stacks, closing the app.
const { withAndroidManifest } = require('expo/config-plugins');

module.exports = (config) =>
  withAndroidManifest(config, (mod) => {
    mod.modResults.manifest.application[0].$['android:gwpAsanMode'] = 'never';
    return mod;
  });
