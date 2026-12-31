import ExpoModulesCore
import MapKit

struct Place: Record {
  @Field(.required) var lat: Double = 0
  @Field(.required) var lon: Double = 0

  var mapItem: MKMapItem {
    let coordinate = CLLocationCoordinate2D(latitude: lat, longitude: lon)
    return MKMapItem(placemark: MKPlacemark(coordinate: coordinate))
  }
}

enum TravelMode: String, Enumerable {
  case drive
  case walk

  var transportType: MKDirectionsTransportType {
    switch self {
    case .drive: return .automobile
    case .walk: return .walking
    }
  }
}

public final class TravelTimeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TravelTime")

    AsyncFunction("estimate") {
      (from: Place, to: Place, mode: TravelMode, arriveAt: Double) async throws -> Double in
      let request = MKDirections.Request()
      request.source = from.mapItem
      request.destination = to.mapItem
      request.transportType = mode.transportType
      request.arrivalDate = Date(timeIntervalSince1970: arriveAt / 1000)
      let answer = try await MKDirections(request: request).calculateETA()
      return answer.expectedTravelTime * 1000
    }
  }
}
