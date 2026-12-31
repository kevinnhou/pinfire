import ExpoModulesCore

public final class RailOverlayModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RailOverlay")

    View(RailOverlayView.self) {
      Prop("area") { (view, area: CameraArea) in
        view.area = area
      }

      Prop("metrics") { (view, metrics: String) in
        view.metricsJSON = metrics
      }

      Prop("network") { (view, network: String) in
        view.networkJSON = network
      }

      Prop("palette") { (view, palette: Palette) in
        view.palette = palette
      }

      OnViewDidUpdateProps { view in
        view.propsChanged()
      }
    }
  }
}
