import MapKit
import UIKit

final class StationAnnotation: NSObject, MKAnnotation {
  @objc dynamic var coordinate: CLLocationCoordinate2D
  let name: String
  /// Off when only VoiceOver needs the station.
  var isNamed: Bool
  /// From the station's mark to the middle of its name, in points.
  var offset: CGPoint

  init(name: String, coordinate: CLLocationCoordinate2D, isNamed: Bool, offset: CGPoint) {
    self.name = name
    self.coordinate = coordinate
    self.isNamed = isNamed
    self.offset = offset
  }
}

struct NameStyle: Equatable {
  let colour: UIColor
  let font: UIFont
  let halo: UIColor
}

/// Grows with the rider's text size, up to a limit that still leaves a map.
func nameFont(for metrics: Metrics) -> UIFont {
  UIFontMetrics(forTextStyle: .caption2).scaledFont(
    for: .systemFont(ofSize: metrics.nameFontSize, weight: .semibold),
    maximumPointSize: metrics.nameMaxFontSize
  )
}

func nameSize(_ name: String, font: UIFont) -> CGSize {
  let size = (name as NSString).size(withAttributes: [.font: font])
  return CGSize(width: size.width.rounded(.up), height: size.height.rounded(.up))
}

/// A station's name with a halo, so it reads over lines and streets.
final class StationNameView: MKAnnotationView {
  static let reuseIdentifier = "PinfireStationName"

  private static let haloWidth: CGFloat = 3.5
  /// Enough for VoiceOver to outline when no name shows.
  private static let unnamedSize = CGSize(width: 24, height: 24)

  private var name = ""
  private var style: NameStyle?

  override init(annotation: MKAnnotation?, reuseIdentifier: String?) {
    super.init(annotation: annotation, reuseIdentifier: reuseIdentifier)
    backgroundColor = .clear
    contentMode = .redraw
    displayPriority = .required
    isAccessibilityElement = true
    isEnabled = false
    isOpaque = false
    isUserInteractionEnabled = false
    accessibilityTraits = .staticText
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  func show(_ station: StationAnnotation, style: NameStyle) {
    let named = nameSize(station.name, font: style.font)
    let size =
      station.isNamed
      ? CGSize(width: named.width + Self.haloWidth, height: named.height + Self.haloWidth)
      : Self.unnamedSize
    if bounds.size != size {
      bounds.size = size
    }
    centerOffset = station.offset
    accessibilityLabel = station.name
    let name = station.isNamed ? station.name : ""
    if name != self.name || style != self.style {
      self.name = name
      self.style = style
      setNeedsDisplay()
    }
  }

  override func draw(_ rect: CGRect) {
    guard let style, !name.isEmpty else {
      return
    }
    let origin = CGPoint(x: Self.haloWidth / 2, y: Self.haloWidth / 2)
    let text = name as NSString
    text.draw(
      at: origin,
      withAttributes: [
        .font: style.font,
        .strokeColor: style.halo,
        // A share of the font size, as a percentage.
        .strokeWidth: 100 * Self.haloWidth / style.font.pointSize,
      ]
    )
    text.draw(at: origin, withAttributes: [.font: style.font, .foregroundColor: style.colour])
  }
}
