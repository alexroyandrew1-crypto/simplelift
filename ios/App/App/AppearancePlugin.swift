import UIKit
import Capacitor

/// Resolved appearance saved by the web app, so the next launch starts with matching bars and background.
enum AppearanceTheme {
    static let key = "simplelift_appearance_theme"
    static var light: Bool { UserDefaults.standard.string(forKey: key) == "light" }
    static let darkBackground = UIColor(red: 10/255, green: 8/255, blue: 40/255, alpha: 1)   // #0a0828
    static let lightBackground = UIColor(red: 246/255, green: 247/255, blue: 249/255, alpha: 1) // #f6f7f9

    static func save(_ theme: String) {
        UserDefaults.standard.set(theme == "light" ? "light" : "dark", forKey: key)
    }

    static func apply(to controller: UIViewController) {
        let light = AppearanceTheme.light
        let color = light ? lightBackground : darkBackground
        controller.view.backgroundColor = color
        if let bridge = (controller as? CAPBridgeViewController)?.bridge {
            bridge.webView?.backgroundColor = color
            bridge.webView?.scrollView.backgroundColor = color
            bridge.webView?.isOpaque = false
        }
        controller.setNeedsStatusBarAppearanceUpdate()
    }
}

/// window.Capacitor.Plugins.Appearance.setTheme({theme: "dark" | "light"})
@objc(AppearancePlugin)
public class AppearancePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppearancePlugin"
    public let jsName = "Appearance"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setTheme", returnType: CAPPluginReturnPromise)
    ]

    @objc func setTheme(_ call: CAPPluginCall) {
        let theme = call.getString("theme") ?? "dark"
        DispatchQueue.main.async {
            AppearanceTheme.save(theme)
            if let vc = self.bridge?.viewController {
                AppearanceTheme.apply(to: vc)
            }
            call.resolve()
        }
    }
}

/// Hosts the Capacitor bridge, registers the local Appearance plugin, and colours the status bar
/// for the saved theme: light icons on the dark blue background, dark icons on the light background.
class BenchBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(AppearancePlugin())
        bridge?.registerPluginInstance(StoreKitPlugin())
    }

    override open func viewDidLoad() {
        super.viewDidLoad()
        AppearanceTheme.apply(to: self)
    }

    override var preferredStatusBarStyle: UIStatusBarStyle {
        AppearanceTheme.light ? .darkContent : .lightContent
    }
}
