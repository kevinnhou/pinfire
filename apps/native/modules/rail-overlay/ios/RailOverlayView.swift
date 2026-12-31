import ExpoModulesCore
import MapKit
import UIKit

struct CameraArea: Record {
  @Field var latitude: Double = 0
  @Field var latitudeDelta: Double = 0
  @Field var longitude: Double = 0
  @Field var longitudeDelta: Double = 0
}

struct Palette: Record {
  @Field var halo: UIColor = .clear
  @Field var hub: UIColor = .clear
  @Field var inside: UIColor = .clear
  @Field var lines: [String: UIColor] = [:]
  @Field var name: UIColor = .clear
}

/// Shows nothing itself. It finds the map beside it and draws on that, because
/// MapKit moves its own shapes with the map, and a view on top would lag behind.
final class RailOverlayView: ExpoView {
  var area: CameraArea?
  var metricsJSON = ""
  var networkJSON = ""
  var palette = Palette()

  private var prepared: PreparedNetwork?
  /// The props `prepared` comes from, or will once it's ready.
  private var preparedFrom: [String] = []
  private var preparation = 0
  private var rail: RailLayer?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    let centre = NotificationCenter.default
    centre.addObserver(
      self, selector: #selector(textSizeChanged),
      name: UIContentSizeCategory.didChangeNotification, object: nil)
    centre.addObserver(
      self, selector: #selector(voiceOverChanged),
      name: UIAccessibility.voiceOverStatusDidChangeNotification, object: nil)
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    attach()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    attach()
  }

  override func willMove(toSuperview newSuperview: UIView?) {
    super.willMove(toSuperview: newSuperview)
    if newSuperview == nil {
      rail?.remove()
      rail = nil
    }
  }

  func propsChanged() {
    if preparedFrom != [networkJSON, metricsJSON] {
      prepare()
    } else {
      draw()
    }
    limitCamera()
  }

  private func attach() {
    guard window != nil, let map = superview?.firstMap, rail?.isOn(map) != true else {
      return
    }
    rail?.remove()
    rail = RailLayer(map: map)
    limitCamera()
    draw()
  }

  private func limitCamera() {
    guard let area, let map = rail?.map else {
      return
    }
    map.cameraBoundary = MKMapView.CameraBoundary(
      coordinateRegion: MKCoordinateRegion(
        center: CLLocationCoordinate2D(latitude: area.latitude, longitude: area.longitude),
        span: MKCoordinateSpan(
          latitudeDelta: area.latitudeDelta, longitudeDelta: area.longitudeDelta)
      )
    )
  }

  private func draw() {
    guard let prepared else {
      return
    }
    let palette = palette
    rail?.update(
      network: prepared,
      look: RailLayer.Look(
        colour: { colour in
          switch colour {
          case .line(let line): palette.lines[line] ?? palette.hub
          case .hub: palette.hub
          case .inside: palette.inside
          }
        },
        name: NameStyle(
          colour: palette.name, font: nameFont(for: prepared.metrics), halo: palette.halo)
      )
    )
  }

  private func prepare() {
    preparedFrom = [networkJSON, metricsJSON]
    preparation += 1
    let (json, preparation) = (networkJSON, preparation)
    do {
      let metrics = try JSONDecoder().decode(Metrics.self, from: Data(metricsJSON.utf8))
      let font = nameFont(for: metrics)
      DispatchQueue.global(qos: .userInitiated).async { [weak self] in
        do {
          let network = try JSONDecoder().decode(Network.self, from: Data(json.utf8))
          let sizes = network.stations.map { nameSize($0.name, font: font) }
          let prepared = PreparedNetwork(network: network, metrics: metrics, nameSizes: sizes)
          DispatchQueue.main.async { [weak self] in
            // Newer props or a new text size may have started another since.
            guard let self, self.preparation == preparation else {
              return
            }
            self.prepared = prepared
            self.draw()
          }
        } catch {
          log.error("RailOverlay can't read its network: \(error)")
        }
      }
    } catch {
      log.error("RailOverlay can't read its metrics: \(error)")
    }
  }

  @objc private func textSizeChanged() {
    prepare()
  }

  @objc private func voiceOverChanged() {
    rail?.redraw()
  }
}

extension UIView {
  fileprivate var firstMap: MKMapView? {
    for view in subviews {
      if let map = view as? MKMapView ?? view.firstMap {
        return map
      }
    }
    return nil
  }
}
