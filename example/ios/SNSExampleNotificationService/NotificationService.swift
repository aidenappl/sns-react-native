import SNS

/// Rich media, buttons, badges, communication notifications and delivery
/// receipts for SNS's notifications (sns-swift's SNSNotificationService).
/// The App Group is the one the app passes to SNSRN.setUp / configure.
final class NotificationService: SNSNotificationService {
  override var appGroup: String? { "group.cloud.appleby.sns.example" }
}
