import MapKit

/// Every zoom's shapes, worked out ahead of time so zooming only swaps them.
struct PreparedNetwork {
  let geometry: NetworkGeometry
  let levels: [PreparedLevel]
  let metrics: Metrics
  let names: NameLayout
  let nameSizes: [CGSize]
  let stations: [Network.Station]

  /// Takes a moment, so call it away from the main thread.
  init(network: Network, metrics: Metrics, nameSizes: [CGSize]) {
    let geometry = NetworkGeometry(network: network, metrics: metrics)
    self.geometry = geometry
    self.metrics = metrics
    self.nameSizes = nameSizes
    stations = network.stations
    names = NameLayout(geometry: geometry, metrics: metrics, network: network, sizes: nameSizes)
    levels = stride(from: metrics.minZoom, through: metrics.maxZoom, by: metrics.levelStep).map {
      PreparedLevel(
        geometry.level(zoom: $0), geometry: geometry, metrics: metrics, stations: network.stations)
    }
  }

  func levelIndex(at zoom: Double) -> Int {
    let index = Int(((zoom - metrics.minZoom) / metrics.levelStep).rounded())
    return min(max(index, 0), levels.count - 1)
  }
}

struct PreparedLevel {
  enum Colour: Hashable {
    case line(String)
    case hub
    case inside
  }

  /// Shapes that share a colour and width, which MapKit draws as one.
  struct Group {
    let colour: Colour
    let polylines: [MKPolyline]
    let width: Double
  }

  /// Later groups are drawn on top.
  let groups: [Group]
  /// Each station's mark, in points from the network's origin.
  let marks: [Box]
  let scale: Double
  let zoom: Double

  /// Links are thinner than the marks they join.
  private static let linkShare = 0.55
  /// MapKit may skip a line with no length, so a lone dot gets a sliver of one.
  private static let shortestPoints = 0.5

  init(
    _ level: LevelGeometry,
    geometry: NetworkGeometry,
    metrics: Metrics,
    stations: [Network.Station]
  ) {
    let scale = geometry.metresPerPoint(zoom: level.zoom)
    let dot = metrics.dot.at(level.zoom)
    let rings = 2 * metrics.ring.at(level.zoom)

    func polyline(_ points: [Vec]) -> MKPolyline {
      let coordinates = points.map { point in
        let (latitude, longitude) = geometry.coordinate(point)
        return CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
      }
      return MKPolyline(coordinates: coordinates, count: coordinates.count)
    }
    func polyline(_ capsule: Capsule) -> MKPolyline {
      let shortest = Self.shortestPoints * scale
      let isDot = distance(capsule.from, capsule.to) < shortest
      return polyline([capsule.from, isDot ? capsule.to + Vec(shortest, 0) : capsule.to])
    }

    let track = Dictionary(grouping: level.lines, by: \.line)
      .sorted { $0.key < $1.key }
      .map { line, drawn in
        Group(
          colour: .line(line),
          polylines: drawn.map { polyline($0.points) },
          width: metrics.line.at(level.zoom)
        )
      }

    let links = level.stations.flatMap(\.links).map { polyline($0) }
    let capsules = zip(stations, level.stations).flatMap { station, mark in
      let ring: Colour = station.lines.count > 1 ? .hub : .line(station.lines[0])
      return mark.capsules.map { (ring: ring, polyline: polyline($0)) }
    }
    let outlines = Dictionary(grouping: capsules, by: \.ring).map { ring, marks in
      Group(colour: ring, polylines: marks.map(\.polyline), width: dot + rings)
    }

    groups =
      track
      + [Group(colour: .hub, polylines: links, width: dot * Self.linkShare + rings)]
      + outlines
      + [
        Group(colour: .inside, polylines: links, width: dot * Self.linkShare),
        Group(colour: .inside, polylines: capsules.map(\.polyline), width: dot),
      ]
    marks = level.stations.map {
      NameLayout.bounds(of: $0, metrics: metrics, scale: scale, zoom: level.zoom)
    }
    self.scale = scale
    zoom = level.zoom
  }
}
