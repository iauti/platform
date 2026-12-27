import Foundation
import Testing

@testable import IautiPlatform
@testable import IautiPlatformUI

@Suite("feedback form")
struct FeedbackFormTests {
  @Test func appLineShowsWhatTheReportCarries() {
    let app = FeedbackReport.App(id: "suitcase", platform: "ios", version: "1.2.0", build: 41, osVersion: "26.1", locale: "de-AT")
    #expect(PlatformFeedbackForm.appLine(app) == "suitcase 1.2.0 (41), ios 26.1, de-AT")
    #expect(PlatformFeedbackForm.appLine(.init(id: "a", platform: "macos", version: "1")) == "a 1, macos")
  }

  @Test func everyKindAndErrorHasWords() {
    let strings = FeedbackFormStrings()
    #expect(Set(FeedbackKind.allCases.map(strings.label(for:))).count == FeedbackKind.allCases.count)
    for error in [FeedbackValidationError.empty, .tooLong, .emailRequired, .invalidEmail, .noSink] {
      #expect(!strings.message(for: error).isEmpty)
    }
  }

  @Test func sentAndQueuedAreToldApart() {
    #expect(PlatformFeedbackForm.isSent(.sent(reportId: "r", threadToken: nil)))
    #expect(!PlatformFeedbackForm.isSent(.queued(reportId: "r")))
  }
}

@Suite("feedback prompt strings")
struct FeedbackPromptStringsTests {
  @Test func errorAndShakeAskDifferently() {
    let strings = FeedbackPromptStrings()
    let error = FeedbackPrompt(trigger: .error, at: Date(), errorName: "URLError")
    let shake = FeedbackPrompt(trigger: .shake, at: Date())
    #expect(strings.title(for: error) == "Something went wrong")
    #expect(strings.title(for: shake) == "Report a problem?")
    #expect(strings.message(for: error) != strings.message(for: shake))
    for word in [strings.report, strings.notNow, strings.errorMessage, strings.shakeMessage] { #expect(!word.isEmpty) }
  }
}
