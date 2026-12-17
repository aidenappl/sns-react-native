# sns-react-native's iOS side: the TurboModule over sns-swift (SNS is
# sns.appleby.cloud, appleby.cloud's push notification service; not AWS SNS).
# React Native's autolinking installs it; the app's Podfile also pins SNS and
# Connect-Swift from git (README "iOS setup").
require 'json'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

Pod::Spec.new do |s|
  s.name         = 'SNSReactNative'
  s.version      = package['version']
  s.summary      = package['description']
  s.homepage     = package['homepage']
  s.license      = package['license']
  s.authors      = package['author']
  s.source       = { :git => 'https://github.com/aidenappl/sns-react-native.git', :tag => "v#{s.version}" }

  s.platforms    = { :ios => '15.1' }
  s.swift_version = '5.0'
  s.source_files = 'ios/**/*.{h,m,mm,swift}'
  s.private_header_files = 'ios/**/*.h'

  # sns-swift 0.1.x: the SDK and SNSNotificationService.
  s.dependency 'SNS', '~> 0.1'

  install_modules_dependencies(s)
end
