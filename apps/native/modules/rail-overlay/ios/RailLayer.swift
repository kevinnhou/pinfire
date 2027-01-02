import MapKit
import UIKit

/// Keeps one map's lines, stations and names in step with its zoom.
@MainActor
final class RailLayer {
  struct Look {
    let colour: (PreparedLevel.Colour) -> UIColor
    let name: NameStyle
  }

  private let delegate: RailDelegate
  private(set) weak var map: MKMapView?

  private var look: Look?
  private var network: PreparedNetwork?

  private var annotations: [Int: StationAnnotation] = [:]
  private var lastSwitch: CFTimeInterval = 0
  private var laterRefresh: Task<Void, Never>?
  private var leaving: [RailShape] = []
  private var shapes: [RailShape] = []
  private var shownLevel: Int?

  init(map: MKMapView) {
    self.map = map
    delegate = RailDelegate(original: map.delegate)
    delegate.onMove = { [weak self] in
      self?.refresh()
    }
    delegate.viewForStation = { [weak self, weak map] station in
      let view =
        map?.dequeueReusableAnnotationView(withIdentifier: StationNameView.reuseIdentifier)
        as? StationNameView
        ?? StationNameView(annotation: station, reuseIdentifier: StationNameView.reuseIdentifier)
      view.annotation = station
      if let style = self?.look?.name {
        view.show(station, style: style)
      }
      return view
    }
    map.delegate = delegate
  }

  func isOn(_ other: MKMapView) -> Bool {
    map === other
  }

  /// Takes everything off the map, until there's another network.
  func clear() {
    network = nil
    map?.removeOverlays(leaving + shapes)
    (leaving, shapes) = ([], [])
    forgetStations()
  }

  /// Gives the map back as it was.
  func remove() {
    clear()
    if let map, map.delegate === delegate {
      map.delegate = delegate.original
    }
  }

  /// The last network's lines stay up until this one's are over them.
  func update(network: PreparedNetwork, look: Look) {
    if network !== self.network {
      forgetStations()
    }
    self.network = network
    self.look = look
    redraw()
  }

  /// Draws the current zoom again, for a change other than the zoom.
  func redraw() {
    guard let network, let zoom = currentZoom else {
      return
    }
    show(network.levelIndex(at: zoom))
  }

  /// Names and levels are kept by number, which means nothing to another network.
  private func forgetStations() {
    map?.removeAnnotations(Array(annotations.values))
    annotations = [:]
    shownLevel = nil
  }

  /// MapKit calls this on every frame of a pan or zoom, so most calls must end
  /// at the first check.
  private func refresh() {
    guard let network, let zoom = currentZoom else {
      return
    }
    let index = network.levelIndex(at: zoom)
    if let shownLevel {
      // A little past halfway, so a zoom resting between two levels stays put.
      let isClose = abs(zoom - network.levels[shownLevel].zoom) < 0.6 * network.metrics.levelStep
      if index == shownLevel || isClose {
        return
      }
    }

    let wait = network.metrics.switchSeconds - (CACurrentMediaTime() - lastSwitch)
    if wait <= 0 {
      show(index)
    } else if laterRefresh == nil {
      laterRefresh = Task { [weak self] in
        await pause(seconds: wait)
        self?.laterRefresh = nil
        self?.refresh()
      }
    }
  }

  /// The map turns neither way, so its width gives the zoom.
  private var currentZoom: Double? {
    guard let map, map.bounds.width > 0, map.visibleMapRect.width > 0 else {
      return nil
    }
    let mapPointsPerPoint = map.visibleMapRect.width / map.bounds.width
    return log2(MKMapSize.world.width / 256 / mapPointsPerPoint)
  }

  private func show(_ index: Int) {
    guard let map, let network, let look else {
      return
    }
    let level = network.levels[index]
    shownLevel = index
    lastSwitch = CACurrentMediaTime()

    let old = shapes
    shapes = level.groups.map { group in
      let shape = RailShape(group.polylines)
      shape.colour = look.colour(group.colour)
      shape.width = group.width
      return shape
    }
    map.addOverlays(shapes)
    // MapKit draws on its own time. The old shapes stay underneath until then,
    // so the lines never blink.
    leaving += old
    let linger = network.metrics.lingerSeconds
    Task { [weak self] in
      await pause(seconds: linger)
      self?.map?.removeOverlays(old)
      self?.leaving.removeAll { shape in old.contains { $0 === shape } }
    }

    showNames(on: map, level: level, network: network, style: look.name)
  }

  private func showNames(
    on map: MKMapView,
    level: PreparedLevel,
    network: PreparedNetwork,
    style: NameStyle
  ) {
    let sides = network.names.names(at: level.zoom)
    var added: [StationAnnotation] = []
    var removed: [StationAnnotation] = []

    for (i, station) in network.stations.enumerated() {
      let side = sides[i]
      guard side != nil || UIAccessibility.isVoiceOverRunning else {
        if let annotation = annotations.removeValue(forKey: i) {
          removed.append(annotation)
        }
        continue
      }

      let mark = level.marks[i]
      let (latitude, longitude) = network.geometry.coordinate(
        Vec(mark.midX, -mark.midY) * level.scale)
      let coordinate = CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
      let offset = side.map { side -> CGPoint in
        let size = network.nameSizes[i]
        let box = side.box(around: mark, width: size.width, height: size.height)
        return CGPoint(x: box.midX - mark.midX, y: box.midY - mark.midY)
      }

      if let annotation = annotations[i] {
        annotation.coordinate = coordinate
        annotation.isNamed = offset != nil
        annotation.offset = offset ?? .zero
        (map.view(for: annotation) as? StationNameView)?.show(annotation, style: style)
      } else {
        let annotation = StationAnnotation(
          name: station.name,
          coordinate: coordinate,
          isNamed: offset != nil,
          offset: offset ?? .zero
        )
        annotations[i] = annotation
        added.append(annotation)
      }
    }

    map.removeAnnotations(removed)
    map.addAnnotations(added)
  }
}

private func pause(seconds: Double) async {
  try? await Task.sleep(nanoseconds: UInt64(max(0, seconds) * 1_000_000_000))
}
