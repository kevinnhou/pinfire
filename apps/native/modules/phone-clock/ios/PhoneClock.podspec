Pod::Spec.new do |s|
  s.name           = 'PhoneClock'
  s.version        = '1.0.0'
  s.summary        = "Tells whether the phone's clock is a 24-hour one"
  s.description    = "Reads the rider's own choice of clock, which JavaScript can't see"
  s.author         = 'PINFIRE'
  s.homepage       = 'https://github.com/kevinnhou/pinfire'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
