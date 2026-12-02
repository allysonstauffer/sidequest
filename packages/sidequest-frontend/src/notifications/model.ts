export const notificationLabels = {
  project_like: "Project likes",
  user_follow: "New followers",
  project_comment: "Project comments",
  sidequest_comment: "Sidequest comments",
  cohost_invite: "Co-host additions",
  collaboration_request: "Collaboration requests",
  collaboration_accepted: "Accepted collaboration requests",
  collaboration_declined: "Declined collaboration requests",
  sidequest_updated: "Sidequest changes",
  sidequest_cancelled: "Sidequest cancellations",
  sidequest_reminder: "Upcoming sidequest reminders"
} as const;

export type NotificationType = keyof typeof notificationLabels;

export type Notification = {
  id: string;
  type: NotificationType;
  actor_id: string | null;
  actor_name: string;
  project_id: string | null;
  project_title: string | null;
  sidequest_id: string | null;
  sidequest_title: string | null;
  sidequest_starts_at: string | null;
  sidequest_location: string | null;
  created_at: string;
  read_at: string | null;
};

export function notificationDestination(
  item: Notification
): string {
  if (item.type === "user_follow" && item.actor_id)
    return `/profile/${item.actor_id}`;
  if (item.type.startsWith("collaboration_"))
    return "/collaborations";
  if (item.sidequest_id)
    return `/sidequests/${item.sidequest_id}`;
  if (item.project_id) return `/projects/${item.project_id}`;
  return "/notifications";
}

export function notificationDescription(
  item: Notification
): string {
  const project = item.project_title || "your project";
  const sidequest = item.sidequest_title || "your sidequest";
  switch (item.type) {
    case "user_follow":
      return "started following you.";
    case "project_like":
      return `liked your project ${project}.`;
    case "project_comment":
      return `commented on your project ${project}.`;
    case "sidequest_comment":
      return `commented on your sidequest ${sidequest}.`;
    case "cohost_invite":
      return `added you as a co-host of ${sidequest}.`;
    case "collaboration_request":
      return `requested to collaborate on ${project}.`;
    case "collaboration_accepted":
      return `accepted your collaboration request for ${project}.`;
    case "collaboration_declined":
      return `declined your collaboration request for ${project}.`;
    case "sidequest_updated":
      return `updated ${sidequest}. Check the latest details.`;
    case "sidequest_cancelled":
      return `cancelled ${sidequest}.`;
    case "sidequest_reminder": {
      const date = item.sidequest_starts_at
        ? new Date(item.sidequest_starts_at)
        : null;
      const when =
        date && !Number.isNaN(date.getTime())
          ? ` on ${date.toLocaleString()}`
          : " soon";
      return `reminder: ${sidequest} starts${when}${item.sidequest_location ? ` at ${item.sidequest_location}` : ""}.`;
    }
  }
}
