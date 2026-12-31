import Foundation

/// A station's mark: a round-ended bar across the lines that stop there.
struct Capsule {
  let from: Vec
  let to: Vec
}

struct StationMark {
  let capsules: [Capsule]
  /// Joins the capsules of a station with lines in separate places.
  let links: [Capsule]
}

struct DrawnLine {
  let line: String
  let points: [Vec]
}

/// Everything on the map at one zoom, in metres.
struct LevelGeometry {
  let lines: [DrawnLine]
  let stations: [StationMark]
  let zoom: Double
}

/// Lays the network out for a zoom. Lines sit a fixed number of points apart,
/// so how far apart that is on the ground depends on the zoom.
struct NetworkGeometry {
  private static let sampleMetres = 25.0
  private static let earthMetres = 40_075_016.7
  private static let metresPerDegree = 111_320.0

  private struct SampledPath {
    let draw: ClosedRange<Int>
    let line: String
    let points: [Vec]
    let sides: [Double]
    let spacing: Double

    func index(at metres: Double) -> Int {
      min(points.count - 1, max(0, Int((metres / spacing).rounded())))
    }
  }

  private let metrics: Metrics
  private let network: Network
  private let paths: [SampledPath]

  init(network: Network, metrics: Metrics) {
    self.metrics = metrics
    self.network = network
    paths = network.paths.map(Self.sample)
  }

  func metresPerPoint(zoom: Double) -> Double {
    let latitude = network.origin.lat * .pi / 180
    return Self.earthMetres * cos(latitude) / (256 * pow(2, zoom))
  }

  func coordinate(_ point: Vec) -> (latitude: Double, longitude: Double) {
    let latitude = network.origin.lat * .pi / 180
    return (
      network.origin.lat + point.y / Self.metresPerDegree,
      network.origin.lon + point.x / (Self.metresPerDegree * cos(latitude))
    )
  }

  /// Curves are smoothed by a set number of points on screen, so they stay
  /// gentle when zoomed out and follow the track when zoomed in.
  func level(zoom: Double) -> LevelGeometry {
    let scale = metresPerPoint(zoom: zoom)
    let samplesPerPoint = scale / Self.sampleMetres
    let halfPitch = (metrics.line.at(zoom) + metrics.gap.at(zoom)) * scale / 2

    let laidOut = paths.map { path in
      LaidOutPath(
        centre: smoothed(
          path.points,
          sigma: min(max(5 * samplesPerPoint, 1.6), 40),
          atEnds: { 2 * $0 - $1 }
        ),
        sides: smoothed(
          path.sides,
          sigma: min(max(9 * samplesPerPoint, 4), 70),
          atEnds: { $1 }
        ),
        halfPitch: halfPitch,
        reach: max(2, Int((3 * samplesPerPoint).rounded()))
      )
    }

    let lines = zip(paths, laidOut).map { path, layout in
      let points = smoothed(
        layout.centre.indices.map { layout.point(at: $0, side: layout.sides[$0]) },
        sigma: max(2.2 * samplesPerPoint, 1),
        atEnds: { 2 * $0 - $1 }
      )
      return DrawnLine(
        line: path.line,
        points: simplified(Array(points[path.draw]), tolerance: max(0.12 * scale, 0.5))
      )
    }
    let stations = network.stations.map { station in
      mark(for: station, laidOut: laidOut)
    }
    return LevelGeometry(lines: lines, stations: stations, zoom: zoom)
  }

  private struct LaidOutPath {
    let centre: [Vec]
    let sides: [Double]
    let halfPitch: Double
    let reach: Int

    func point(at index: Int, side: Double) -> Vec {
      let from = centre[max(0, index - reach)]
      let to = centre[min(centre.count - 1, index + reach)]
      let along = to - from
      let length = max(hypot(along.x, along.y), .leastNonzeroMagnitude)
      let left = Vec(-along.y, along.x) / length
      return centre[index] + left * side * halfPitch
    }
  }

  private func mark(for station: Network.Station, laidOut: [LaidOutPath]) -> StationMark {
    let capsules = station.bundles.map { bundle -> Capsule in
      let anchor = bundle[0]
      let layout = laidOut[anchor.path]
      let sides = bundle.map { call in
        laidOut[call.path].sides[paths[call.path].index(at: call.at)] * call.facing
      }
      let index = paths[anchor.path].index(at: anchor.at)
      return Capsule(
        from: layout.point(at: index, side: sides.min() ?? 0),
        to: layout.point(at: index, side: sides.max() ?? 0)
      )
    }
    let links = capsules.indices.dropFirst().compactMap { i in
      closestEnds(of: capsules[i], among: capsules[..<i])
    }
    return StationMark(capsules: capsules, links: links)
  }

  private func closestEnds(of capsule: Capsule, among others: ArraySlice<Capsule>) -> Capsule? {
    others
      .flatMap { other in
        [other.from, other.to].flatMap { end in
          [Capsule(from: end, to: capsule.from), Capsule(from: end, to: capsule.to)]
        }
      }
      .min { distance($0.from, $0.to) < distance($1.from, $1.to) }
  }

  private static func sample(_ path: Network.Path) -> SampledPath {
    var corners: [Vec] = []
    var cornerSides: [Double] = []
    var along: [Double] = []
    var (point, side) = (Vec.zero, 0.0)
    for i in stride(from: 0, to: path.points.count - 2, by: 3) {
      let step = Vec(path.points[i], path.points[i + 1])
      point += step
      side += path.points[i + 2]
      along.append((along.last ?? -hypot(step.x, step.y)) + hypot(step.x, step.y))
      corners.append(point)
      cornerSides.append(side)
    }

    let length = along[along.count - 1]
    let steps = max(2, Int((length / sampleMetres).rounded()))
    let spacing = length / Double(steps)
    var leg = 0
    var points: [Vec] = []
    var sides: [Double] = []
    for step in 0...steps {
      let target = Double(step) * spacing
      while leg < corners.count - 2, along[leg + 1] < target {
        leg += 1
      }
      let share = (target - along[leg]) / max(along[leg + 1] - along[leg], .leastNonzeroMagnitude)
      points.append(corners[leg] + (corners[leg + 1] - corners[leg]) * share)
      sides.append(cornerSides[leg] + (cornerSides[leg + 1] - cornerSides[leg]) * share)
    }

    let first = min(steps - 1, max(0, Int((path.draw[0] / spacing).rounded())))
    let last = min(steps, max(first + 1, Int((path.draw[1] / spacing).rounded())))
    return SampledPath(
      draw: first...last, line: path.line, points: points, sides: sides, spacing: spacing)
  }
}

func distance(_ a: Vec, _ b: Vec) -> Double {
  hypot(a.x - b.x, a.y - b.y)
}

/// What smoothing needs from a value, so it can run on points and on numbers.
protocol Smoothable {
  static var zero: Self { get }
  static func + (a: Self, b: Self) -> Self
  static func - (a: Self, b: Self) -> Self
  static func * (scale: Double, value: Self) -> Self
}

extension Double: Smoothable {}
extension SIMD2: Smoothable where Scalar == Double {}

/// A Gaussian blur, near enough: three moving averages in a row. `atEnds` gives
/// the value to use past an end, from the end and its mirror image.
func smoothed<Value: Smoothable>(
  _ values: [Value],
  sigma: Double,
  atEnds: (_ end: Value, _ mirrored: Value) -> Value
) -> [Value] {
  let reach = Int(2 * sigma) / 2
  let last = values.count - 1
  guard reach > 0, last > 0 else {
    return values
  }
  let share = 1 / Double(2 * reach + 1)
  var current = values
  for _ in 0..<3 {
    let before = current
    func value(at index: Int) -> Value {
      if index < 0 {
        return atEnds(before[0], before[min(-index, last)])
      }
      if index > last {
        return atEnds(before[last], before[max(0, 2 * last - index)])
      }
      return before[index]
    }
    var sum = Value.zero
    for i in -reach...reach {
      sum = sum + value(at: i)
    }
    for i in 0...last {
      current[i] = share * sum
      sum = sum + value(at: i + reach + 1) - value(at: i - reach)
    }
  }
  return current
}

/// Douglas-Peucker: drops points that move the line less than the tolerance.
func simplified(_ points: [Vec], tolerance: Double) -> [Vec] {
  var kept = [Bool](repeating: false, count: points.count)
  kept[0] = true
  kept[points.count - 1] = true
  var spans = [(0, points.count - 1)]
  while let (first, last) = spans.popLast() {
    let chord = points[last] - points[first]
    let length = max(hypot(chord.x, chord.y), .leastNonzeroMagnitude)
    var furthest = 0
    var furthestOff = tolerance
    for i in first..<last where i > first {
      let offset = points[i] - points[first]
      let off = abs(offset.x * chord.y - offset.y * chord.x) / length
      if off > furthestOff {
        furthest = i
        furthestOff = off
      }
    }
    if furthest > 0 {
      kept[furthest] = true
      spans.append((first, furthest))
      spans.append((furthest, last))
    }
  }
  return zip(points, kept).compactMap { $1 ? $0 : nil }
}
