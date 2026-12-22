# Temporary podspec for React Native autolinking and `pod 'AppOps', :git => …` installs.
# CocoaPods trunk is read-only, so this is never published there; Swift Package Manager
# (Package.swift at the repo root) is the main way to install the Swift SDK.
#
# All subspecs compile into one `AppOps` module, so Review and Sentry code is reached with
# `import AppOps` alone when installed through CocoaPods.
Pod::Spec.new do |s|
  s.name         = 'AppOps'
  s.version      = '0.1.0'
  s.summary      = 'Update rules, notices, feedback and review moments from one manifest.'
  s.description  = <<~DESC
    AppOps reads one JSON manifest per app and decides whether to ask for an update, which
    notices to show, how feedback is collected and when to ask for a review. Plugins choose
    where the manifest comes from and where feedback goes. No third-party dependencies.
  DESC
  s.homepage     = 'https://github.com/gugell/app-ops'
  s.license      = { :type => 'MIT', :file => 'LICENSE' }
  s.author       = { 'AppOps' => 'appops@example.com' }
  s.source       = { :git => 'https://github.com/gugell/app-ops.git', :tag => "v#{s.version}" }

  s.swift_versions = ['6.0']
  s.ios.deployment_target  = '15.0'
  s.osx.deployment_target  = '12.0'
  s.tvos.deployment_target = '15.0'

  s.default_subspecs = 'Core'

  s.subspec 'Core' do |core|
    core.source_files = 'sdks/apple/Sources/AppOps/**/*.swift'
    core.resource_bundles = { 'AppOpsPrivacy' => ['sdks/apple/Sources/AppOps/PrivacyInfo.xcprivacy'] }
    core.frameworks = 'Foundation', 'CryptoKit'
  end

  s.subspec 'Review' do |review|
    review.dependency 'AppOps/Core'
    review.source_files = 'sdks/apple/Sources/AppOpsReview/**/*.swift'
    review.frameworks = 'StoreKit'
  end

  s.subspec 'UI' do |ui|
    ui.dependency 'AppOps/Core'
    ui.source_files = 'sdks/apple/Sources/AppOpsUI/**/*.swift'
    ui.frameworks = 'SwiftUI'
  end

  s.subspec 'Sentry' do |sentry|
    sentry.dependency 'AppOps/Core'
    sentry.source_files = 'sdks/apple/Sources/AppOpsSentry/**/*.swift'
  end
end
