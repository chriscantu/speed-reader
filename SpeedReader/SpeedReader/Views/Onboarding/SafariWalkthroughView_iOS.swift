#if os(iOS)
import SwiftUI

/// Phase 2 walkthrough for iOS: 4-step wizard showing how to use SpeedReader in Safari.
struct SafariWalkthroughViewIOS: View {
    var onComplete: () -> Void
    var isReplay: Bool = false

    @State private var currentStep = 0
    @Environment(OnboardingCoordinator.self) private var coordinator: OnboardingCoordinator?
    @Environment(\.verticalSizeClass) private var verticalSizeClass

    private let totalSteps = 4

    /// iPhone in landscape, where normal spacing pushes each step's description below the fold.
    private var isShort: Bool { verticalSizeClass == .compact }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                HStack(spacing: 6) {
                    ForEach(0..<totalSteps, id: \.self) { step in
                        RoundedRectangle(cornerRadius: 2)
                            .fill(step <= currentStep ? Color.accentColor : Color.secondary.opacity(0.3))
                            .frame(width: 28, height: 4)
                    }
                }
                Spacer()
                Button("Skip") { onComplete() }
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            .padding(.horizontal, 24)
            .padding(.top, isShort ? 8 : 16)

            TabView(selection: $currentStep) {
                step1.tag(0)
                step2.tag(1)
                step3.tag(2)
                step4.tag(3)
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .onChange(of: currentStep) { _, newStep in
                if !isReplay {
                    coordinator?.recordStep(newStep)
                }
            }

            Button(currentStep < totalSteps - 1 ? "Next" : "Got it") {
                if currentStep < totalSteps - 1 {
                    withAnimation { currentStep += 1 }
                } else {
                    onComplete()
                }
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .padding(.horizontal, 24)
            .padding(.bottom, isShort ? 8 : 32)
        }
    }

    // MARK: - Steps

    private var step1: some View {
        stepPage {
            Image(systemName: "safari")
                .font(.system(size: 56))
                .foregroundStyle(Color.accentColor)
            Text("Open Safari")
                .font(.title2).fontWeight(.semibold)
            Text("Navigate to any article or web page you'd like to read")
                .font(.subheadline).foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 32)
        }
    }

    private var step2: some View {
        stepPage {
            SafariAddressBar()
                .padding(.horizontal, 32)
            Text("Tap the puzzle piece")
                .font(.title2).fontWeight(.semibold)
            Text("It's in the address bar \u{2014} this opens your extensions")
                .font(.subheadline).foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 32)
        }
    }

    private var step3: some View {
        stepPage {
            ExtensionMenu()
                .padding(.horizontal, 40)
            Text("Tap SpeedReader")
                .font(.title2).fontWeight(.semibold)
            Text("Look for the red icon \u{2014} the page content will load into the speed reader")
                .font(.subheadline).foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 32)
        }
    }

    private var step4: some View {
        stepPage {
            RSVPOverlayPreview(showKeyboardHints: false)
                .padding(.horizontal, 32)
            Text("You're reading!")
                .font(.title2).fontWeight(.semibold)
            Text("Tap anywhere to pause. Use \u{2039} \u{203A} to skip between sentences.")
                .font(.subheadline).foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 32)
        }
    }

    private func stepPage(@ViewBuilder content: () -> some View) -> some View {
        ScrollWhenTooTall {
            VStack(spacing: isShort ? 8 : 24) {
                content()
            }
            .padding(.vertical, isShort ? 0 : 16)
        }
    }
}
#endif
