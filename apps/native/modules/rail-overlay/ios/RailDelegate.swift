import MapKit
import UIKit

/// Many lines drawn in one colour and width.
final class RailShape: MKMultiPolyline {
  var colour = UIColor.clear
  var width: CGFloat = 0
}

/// Sits in front of the map's own delegate, react-native-maps, and answers only
/// for our shapes and names. Everything else goes straight through.
final class RailDelegate: NSObject, MKMapViewDelegate {
  var onMove: (@MainActor () -> Void)?
  var viewForStation: (@MainActor (StationAnnotation) -> MKAnnotationView)?

  /// Read only on the main thread, but by overrides that can't declare it.
  nonisolated(unsafe) private(set) weak var original: MKMapViewDelegate?

  init(original: MKMapViewDelegate?) {
    self.original = original
  }

  override func responds(to selector: Selector!) -> Bool {
    super.responds(to: selector) || original?.responds(to: selector) == true
  }

  override func forwardingTarget(for selector: Selector!) -> Any? {
    original?.responds(to: selector) == true ? original : super.forwardingTarget(for: selector)
  }

  func mapView(_ mapView: MKMapView, rendererFor overlay: MKOverlay) -> MKOverlayRenderer {
    guard let shape = overlay as? RailShape else {
      return original?.mapView?(mapView, rendererFor: overlay)
        ?? MKOverlayRenderer(overlay: overlay)
    }
    let renderer = MKMultiPolylineRenderer(multiPolyline: shape)
    renderer.strokeColor = shape.colour
    renderer.lineWidth = shape.width
    renderer.lineCap = .round
    renderer.lineJoin = .round
    return renderer
  }

  func mapView(_ mapView: MKMapView, viewFor annotation: MKAnnotation) -> MKAnnotationView? {
    guard let station = annotation as? StationAnnotation else {
      return original?.mapView?(mapView, viewFor: annotation)
    }
    return viewForStation?(station)
  }

  func mapViewDidChangeVisibleRegion(_ mapView: MKMapView) {
    original?.mapViewDidChangeVisibleRegion?(mapView)
    onMove?()
  }
}
