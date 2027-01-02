import Foundation

/// A rectangle on screen in points, with y pointing down.
struct Box {
  var minX: Double
  var minY: Double
  var maxX: Double
  var maxY: Double

  var midX: Double { (minX + maxX) / 2 }
  var midY: Double { (minY + maxY) / 2 }

  func overlaps(_ other: Box, across: Double = 0, down: Double = 0) -> Bool {
    minX - across < other.maxX && maxX + across > other.minX
      && minY - down < other.maxY && maxY + down > other.minY
  }
}

enum NameSide: CaseIterable {
  case below
  case right
  case left
  case above

  /// Where a name of this size goes around a station's mark.
  func box(around mark: Box, width: Double, height: Double) -> Box {
    let besideGap = 4.0
    let (x, y): (Double, Double)
    switch self {
    case .below: (x, y) = (mark.midX - width / 2, mark.maxY)
    case .right: (x, y) = (mark.maxX + besideGap, mark.midY - height / 2)
    case .left: (x, y) = (mark.minX - besideGap - width, mark.midY - height / 2)
    case .above: (x, y) = (mark.midX - width / 2, mark.minY - height)
    }
    return Box(minX: x, minY: y, maxX: x + width, maxY: y + height)
  }
}

/// Decides which stations are named as the rider zooms in, and on which side.
///
/// Higher ranks go first. A name that has appeared stays, and keeps its side
/// where it can. The result depends only on the zoom, so panning never moves one.
struct NameLayout {
  /// How far apart zooms with different names are.
  private static let step = 0.5

  private let bands: [[Int: NameSide]]
  private let minZoom: Double

  init(geometry: NetworkGeometry, metrics: Metrics, network: Network, sizes: [CGSize]) {
    minZoom = metrics.minZoom
    let highestFirst = network.stations.indices
      .filter { !network.stations[$0].hidesName }
      .sorted { a, b in
        let (first, second) = (network.stations[a], network.stations[b])
        return first.rank == second.rank
          ? (first.name.count, a) < (second.name.count, b)
          : first.rank > second.rank
      }

    var placed: [Int: NameSide] = [:]
    bands = stride(from: metrics.minZoom, through: metrics.maxZoom, by: Self.step).map { zoom in
      // Stations only move apart from here to the next step, so a name that fits
      // now keeps fitting.
      let level = geometry.level(zoom: zoom)
      let scale = geometry.metresPerPoint(zoom: zoom)
      let marks = level.stations.map {
        Self.bounds(of: $0, metrics: metrics, scale: scale, zoom: zoom)
      }
      let earlier = placed
      placed = [:]
      guard let band = metrics.names.last(where: { $0.zoom <= zoom }) else {
        return placed
      }

      var boxes: [Box] = []
      let order =
        highestFirst.filter { earlier[$0] != nil } + highestFirst.filter { earlier[$0] == nil }
      for station in order where network.stations[station].rank >= band.minRank {
        let sides = [earlier[station]].compactMap { $0 } + NameSide.allCases
        for side in sides {
          let size = sizes[station]
          let box = side.box(around: marks[station], width: size.width, height: size.height)
          let isBlocked =
            boxes.contains { box.overlaps($0, across: band.gapAcross, down: band.gapDown) }
            || band.clearOfDots
              && marks.indices.contains { $0 != station && box.overlaps(marks[$0]) }
          if !isBlocked {
            boxes.append(box)
            placed[station] = side
            break
          }
        }
      }
      return placed
    }
  }

  func names(at zoom: Double) -> [Int: NameSide] {
    let band = Int(((zoom - minZoom) / Self.step).rounded(.down))
    return bands[min(max(band, 0), bands.count - 1)]
  }

  /// A station's mark on screen, measured from the network's origin.
  static func bounds(of station: StationMark, metrics: Metrics, scale: Double, zoom: Double) -> Box
  {
    let reach = metrics.dot.at(zoom) / 2 + metrics.ring.at(zoom)
    let ends = station.capsules.flatMap { [$0.from / scale, $0.to / scale] }
    let (xs, ys) = (ends.map(\.x), ends.map { -$0.y })
    return Box(
      minX: (xs.min() ?? 0) - reach,
      minY: (ys.min() ?? 0) - reach,
      maxX: (xs.max() ?? 0) + reach,
      maxY: (ys.max() ?? 0) + reach
    )
  }
}
