// Autolinking: the Android package class (iOS uses SNSReactNative.podspec).
module.exports = {
  dependency: {
    platforms: {
      android: {
        packageImportPath: 'import cloud.appleby.sns.reactnative.SNSPackage;',
        packageInstance: 'new SNSPackage()',
      },
    },
  },
};
