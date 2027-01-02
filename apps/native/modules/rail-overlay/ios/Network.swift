import Foundation

/// Metres east and north of the network's origin.
typealias Vec = SIMD2<Double>

/// The merged network, as `lib/network.ts` describes it.
struct Network: Decodable {
  struct Origin: Decodable {
    let lat: Double
    let lon: Double
  }

  struct Path: Decodable {
    let draw: [Double]
    let line: String
    let points: [Double]

    fileprivate var goesSomewhere: Bool {
      draw.count == 2 && points.count.isMultiple(of: 3)
        && stride(from: 3, to: points.count, by: 3).contains {
          points[$0] != 0 || points[$0 + 1] != 0
        }
    }
  }

  struct Call: Decodable {
    let at: Double
    let facing: Double
    let path: Int
  }

  struct Station: Decodable {
    let bundles: [[Call]]
    /// For when something else shows its name. VoiceOver still reads it.
    let hidesName: Bool
    /// Stands out from the rest, rather than being in its line's colour.
    let isHub: Bool
    let line: String
    let name: String
    /// The highest get their names first.
    let rank: Int

    fileprivate func isOn(_ paths: [Path]) -> Bool {
      !bundles.isEmpty
        && bundles.allSatisfy { bundle in
          !bundle.isEmpty && bundle.allSatisfy { paths.indices.contains($0.path) }
        }
    }
  }

  private enum CodingKeys: CodingKey {
    case origin, paths, stations
  }

  let origin: Origin
  let paths: [Path]
  let stations: [Station]

  /// Laying it out takes all this for granted, so it's checked here, once.
  init(from decoder: Decoder) throws {
    let values = try decoder.container(keyedBy: CodingKeys.self)
    origin = try values.decode(Origin.self, forKey: .origin)
    paths = try values.decode([Path].self, forKey: .paths)
    stations = try values.decode([Station].self, forKey: .stations)

    if let index = paths.firstIndex(where: { !$0.goesSomewhere }) {
      throw DecodingError.dataCorruptedError(
        forKey: .paths, in: values, debugDescription: "Path \(index) doesn't go anywhere")
    }
    if let station = stations.first(where: { !$0.isOn(paths) }) {
      throw DecodingError.dataCorruptedError(
        forKey: .stations, in: values, debugDescription: "\(station.name) isn't on a path")
    }
  }
}

/// A value that changes with zoom, as `[zoom, value]` pairs in order. It holds
/// steady outside them.
struct ZoomStops: Decodable {
  private let stops: [[Double]]

  init(from decoder: Decoder) throws {
    stops = try decoder.singleValueContainer().decode([[Double]].self)
    guard !stops.isEmpty, stops.allSatisfy({ $0.count == 2 }) else {
      throw DecodingError.dataCorrupted(
        .init(codingPath: decoder.codingPath, debugDescription: "Expected [zoom, value] pairs")
      )
    }
  }

  func at(_ zoom: Double) -> Double {
    guard let after = stops.firstIndex(where: { $0[0] >= zoom }) else {
      return stops[stops.count - 1][1]
    }
    guard after > 0 else {
      return stops[0][1]
    }
    let (from, to) = (stops[after - 1], stops[after])
    return from[1] + (to[1] - from[1]) * (zoom - from[0]) / (to[0] - from[0])
  }
}

/// Sizes in points and how they change with zoom. Set from JavaScript, so they
/// can be tuned without a new build.
struct Metrics: Decodable {
  struct NameBand: Decodable {
    /// Leaves out names that would cover another station.
    let clearOfDots: Bool
    let gapAcross: Double
    let gapDown: Double
    /// Only stations of this rank or higher get a name.
    let minRank: Int
    let zoom: Double
  }

  let dot: ZoomStops
  let gap: ZoomStops
  /// How long the last level stays up while the next one draws over it.
  let lingerSeconds: Double
  /// How much zoom passes before the lines are laid out again.
  let levelStep: Double
  let line: ZoomStops
  let maxZoom: Double
  let minZoom: Double
  /// In order of zoom. Nothing is named before the first.
  let names: [NameBand]
  let nameFontSize: Double
  let nameMaxFontSize: Double
  let ring: ZoomStops
  /// The least time between two changes of level.
  let switchSeconds: Double
}
