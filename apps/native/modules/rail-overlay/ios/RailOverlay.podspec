Pod::Spec.new do |s|
  s.name           = 'RailOverlay'
  s.version        = '1.0.0'
  s.summary        = 'Draws the rail network on Apple Maps'
  s.description    = 'Draws rail lines side by side, with stations and names that follow the zoom'
  s.author         = 'PINFIRE'
  s.homepage       = 'https://github.com/kevinnhou/pinfire'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'MapKit'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    # Working out every zoom takes seconds without this, which development
    # builds leave off.
    'SWIFT_OPTIMIZATION_LEVEL' => '-O'
  }
end
