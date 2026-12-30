#if os(iOS)
import SwiftUI

/// Centers its content, and scrolls when the content is taller than the space available.
///
/// Without scrolling, SwiftUI truncates text or pushes it off screen in short sheets
/// (an iPad form sheet, or an iPhone in landscape).
struct ScrollWhenTooTall<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        GeometryReader { proxy in
            ScrollView {
                content
                    .frame(maxWidth: .infinity, minHeight: proxy.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
            .scrollIndicatorsFlash(onAppear: true)
        }
    }
}
#endif
