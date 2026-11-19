const { withAndroidManifest } = require('@expo/config-plugins');

/**
 * Expo Config Plugin to declare hardware features as optional in AndroidManifest.xml.
 *
 * This resolves Google Play Console warnings:
 * - android.hardware.screen.portrait (implied by portrait orientation)
 * - android.hardware.wifi (implied by network/wifi state permissions)
 * - android.hardware.camera & autofocus (implied by camera permission)
 */
const withHardwareFeatures = (config) => {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;

    if (!manifest['uses-feature']) {
      manifest['uses-feature'] = [];
    }

    const optionalFeatures = [
      'android.hardware.screen.portrait',
      'android.hardware.wifi',
      'android.hardware.camera',
      'android.hardware.camera.autofocus',
    ];

    for (const feature of optionalFeatures) {
      const existing = manifest['uses-feature'].find(
        (f) => f.$ && f.$['android:name'] === feature
      );
      if (existing) {
        existing.$['android:required'] = 'false';
      } else {
        manifest['uses-feature'].push({
          $: {
            'android:name': feature,
            'android:required': 'false',
          },
        });
      }
    }

    return modConfig;
  });
};

module.exports = withHardwareFeatures;
