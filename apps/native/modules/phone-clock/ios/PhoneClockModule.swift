import ExpoModulesCore
import Foundation

public final class PhoneClockModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PhoneClock")

    Function("shows24Hours") { () -> Bool in
      // This follows the 24-Hour Time switch, as well as the region.
      [.zeroToTwentyThree, .oneToTwentyFour].contains(Locale.current.hourCycle)
    }
  }
}
