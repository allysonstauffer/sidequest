import os
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from notification_emails import EmailSettings, build_notification_email, notification_email_lifespan, process_notification_jobs
from post_handling import app
from test_notification_emails import ENV, JOB


class NotificationJobTests(unittest.TestCase):
    def test_every_new_event_has_specific_email_wording_and_destination(self):
        settings = EmailSettings.from_env(ENV)
        for event, wording, destination in (
            ("collaboration_accepted", "accepted your collaboration", "/collaborations"),
            ("collaboration_declined", "declined your collaboration", "/collaborations"),
            ("sidequest_updated", "updated", f"/sidequests/{JOB['sidequest_id']}"),
            ("sidequest_cancelled", "cancelled", f"/sidequests/{JOB['sidequest_id']}"),
            ("sidequest_reminder", "starts at", f"/sidequests/{JOB['sidequest_id']}"),
        ):
            with self.subTest(event=event):
                mail = build_notification_email({**JOB, "type": event, "actor_id": None if event == "sidequest_reminder" else JOB["actor_id"]}, settings)
                text = mail.get_body(preferencelist=("plain",)).get_content()
                self.assertIn(wording, text)
                self.assertIn(destination, text)
                self.assertIn("/settings#notifications", text)
                self.assertNotIn("new notification in your SideQuest inbox", text)

    def test_deleted_sidequest_uses_inbox_instead_of_a_broken_event_link(self):
        mail = build_notification_email({**JOB, "type": "sidequest_cancelled", "sidequest_id": None}, EmailSettings.from_env(ENV))
        self.assertIn("View on SideQuest: " + ENV["SIDEQUEST_APP_URL"] + "/notifications", mail.get_body(preferencelist=("plain",)).get_content())

    def test_scheduler_checks_secret_before_any_database_or_email_work(self):
        with patch.dict(os.environ, {"CRON_SECRET": "synthetic-cron-secret"}), patch("post_handling.process_notification_jobs") as process:
            client = TestClient(app)
            for method in (client.get, client.post):
                for header in ({}, {"Authorization": "Bearer incorrect"}):
                    self.assertEqual(method("/api/cron/notifications", headers=header).status_code, 401)
            process.assert_not_called()

    def test_missing_secret_fails_closed_and_success_returns_only_counts(self):
        with patch.dict(os.environ, {"CRON_SECRET": ""}), patch("post_handling.process_notification_jobs") as process:
            self.assertEqual(TestClient(app).get("/api/cron/notifications").status_code, 503)
            process.assert_not_called()
        with patch.dict(os.environ, {"CRON_SECRET": "synthetic-cron-secret"}), patch("post_handling.process_notification_jobs", return_value={"reminders_created": 2, "email_jobs_processed": 3, "email_enabled": True}) as process:
            response = TestClient(app).post("/api/cron/notifications", headers={"Authorization": "Bearer synthetic-cron-secret"})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["email_jobs_processed"], 3)
            process.assert_called_once_with()

    def test_scheduler_failure_does_not_expose_private_configuration(self):
        with patch.dict(os.environ, {"CRON_SECRET": "synthetic-cron-secret"}), patch("post_handling.process_notification_jobs", side_effect=RuntimeError("private-email@example.invalid secret")):
            with self.assertLogs(level="ERROR") as logs:
                response = TestClient(app).get("/api/cron/notifications", headers={"Authorization": "Bearer synthetic-cron-secret"})
            self.assertEqual(response.status_code, 503)
            self.assertNotIn("private-email", response.text + str(logs.output))
            self.assertNotIn(" secret", response.text + str(logs.output))

    def test_processing_enqueues_reminders_and_drains_a_bounded_batch(self):
        client = MagicMock()
        client.rpc.return_value.execute.return_value = SimpleNamespace(data=2)
        with patch.dict(os.environ, ENV, clear=True), patch("notification_emails.create_client", return_value=client), patch("notification_emails.NotificationEmailWorker") as worker:
            worker.return_value.deliver_one.return_value = True
            result = process_notification_jobs(max_jobs=3)
            self.assertEqual(result, {"reminders_created": 2, "email_jobs_processed": 3, "email_enabled": True})
            self.assertEqual(worker.return_value.deliver_one.call_count, 3)
            client.rpc.assert_called_once_with("enqueue_due_sidequest_reminders", {})

    def test_disabled_email_still_creates_in_app_reminders_without_starting_delivery(self):
        client = MagicMock()
        client.rpc.return_value.execute.return_value = SimpleNamespace(data=2)
        with patch.dict(os.environ, {**ENV, "NOTIFICATION_EMAIL_ENABLED": "false"}, clear=True), patch("notification_emails.create_client", return_value=client), patch("notification_emails.NotificationEmailWorker") as worker:
            self.assertEqual(process_notification_jobs()["email_jobs_processed"], 0)
            worker.assert_not_called()

    def test_processing_stops_at_deadline_and_rejects_unconfirmed_reminder_results(self):
        client = MagicMock()
        client.rpc.return_value.execute.return_value = SimpleNamespace(data=0)
        with patch.dict(os.environ, ENV, clear=True), patch("notification_emails.create_client", return_value=client), patch("notification_emails.NotificationEmailWorker") as worker:
            with patch("notification_emails.time.monotonic", side_effect=[0, 21]):
                self.assertEqual(process_notification_jobs()["email_jobs_processed"], 0)
            worker.return_value.deliver_one.assert_not_called()
            for invalid in (None, True, -1, "2"):
                client.rpc.return_value.execute.return_value = SimpleNamespace(data=invalid)
                with self.subTest(result=invalid), self.assertRaises(RuntimeError):
                    process_notification_jobs()

    def test_vercel_lifespan_never_starts_a_persistent_background_worker(self):
        from fastapi import FastAPI
        with patch.dict(os.environ, {**ENV, "VERCEL": "1"}, clear=True), patch("notification_emails.run_email_worker") as run, patch("notification_emails.listen_for_notification_emails") as listen:
            with TestClient(FastAPI(lifespan=notification_email_lifespan)):
                run.assert_not_called()
                listen.assert_not_called()


if __name__ == "__main__":
    unittest.main()
