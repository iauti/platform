# Temporary podspec for React Native autolinking and `pod 'IautiPlatform', :git => …` installs.
# CocoaPods trunk is read-only, so this is never published there; Swift Package Manager
# (Package.swift at the repo root) is the main way to install the Swift SDK.
#
# All subspecs compile into one `IautiPlatform` module, so Cloud, Review and Sentry code is reached with
# `import IautiPlatform` alone when installed through CocoaPods.
Pod::Spec.new do |s|
  s.name         = 'IautiPlatform'
  s.version      = '0.5.0'
  s.summary      = 'Update rules, notices, feedback and review moments from one manifest.'
  s.description  = <<~DESC
    IAUTI Platform reads one JSON manifest per app and decides whether to ask for an update, which
    notices to show, how feedback is collected and when to ask for a review. Plugins choose
    where the manifest comes from and where feedback goes. No third-party dependencies.
  DESC
  s.homepage     = 'https://github.com/iauti/platform'
  s.license      = { :type => 'MIT', :file => 'LICENSE' }
  s.author       = 'IAUTI Labs'
  s.source       = { :git => 'https://github.com/iauti/platform.git', :tag => "v#{s.version}" }

  s.swift_versions = ['6.0']
  s.ios.deployment_target  = '15.0'
  s.osx.deployment_target  = '12.0'
  s.tvos.deployment_target = '15.0'

  s.default_subspecs = 'Core'

  s.subspec 'Core' do |core|
    core.source_files = 'sdks/apple/Sources/IautiPlatform/**/*.swift'
    core.resource_bundles = { 'IautiPlatformPrivacy' => ['sdks/apple/Sources/IautiPlatform/PrivacyInfo.xcprivacy'] }
    core.frameworks = 'Foundation', 'CryptoKit', 'StoreKit'
  end

  s.subspec 'Cloud' do |cloud|
    cloud.dependency 'IautiPlatform/Core'
    cloud.source_files = 'sdks/apple/Sources/IautiPlatformCloud/**/*.swift'
  end

  s.subspec 'Review' do |review|
    review.dependency 'IautiPlatform/Core'
    review.source_files = 'sdks/apple/Sources/IautiPlatformReview/**/*.swift'
    review.frameworks = 'StoreKit'
  end

  s.subspec 'UI' do |ui|
    ui.dependency 'IautiPlatform/Core'
    ui.source_files = 'sdks/apple/Sources/IautiPlatformUI/**/*.swift'
    ui.resource_bundles = { 'IautiPlatformUI' => ['sdks/apple/Sources/IautiPlatformUI/Resources/*.xcstrings'] }
    ui.frameworks = 'SwiftUI'
  end

  s.subspec 'Sentry' do |sentry|
    sentry.dependency 'IautiPlatform/Core'
    sentry.source_files = 'sdks/apple/Sources/IautiPlatformSentry/**/*.swift'
  end
end
