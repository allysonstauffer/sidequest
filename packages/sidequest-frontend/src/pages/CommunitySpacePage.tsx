import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent
} from "react";
import { Link, useParams } from "react-router-dom";
import DashboardLayout from "../components/DashboardLayout";
import { useAuth } from "../auth/useAuth";
import { supabase } from "../lib/supabase";
import { storedImageUrl } from "../lib/storedImageUrl";
import {
  deleteCommunityImagePost,
  publishCommunityImagePost
} from "../lib/imageUploadApi";
import {
  loadMessagePage,
  type HistoryMessage
} from "../messages/messageHistory";
import { useMessageHistory } from "../messages/useMessageHistory";
import { useMessageScroll } from "../messages/useMessageScroll";
import MessageHistoryControls from "../messages/MessageHistoryControls";
import "./CommunitySpacePage.css";

type Community = {
  id: string;
  name: string;
  description: string;
  hobby: string | null;
  created_by: string | null;
};

type Entry = {
  id: string;
  author_id: string;
  body: string;
  created_at: string;
  image_path?: string | null;
};

type Section = "posts" | "chat" | "members";

function memberName(
  id: string,
  names: Record<string, string>
): string {
  return names[id] ?? `Member ${id.slice(0, 8)}`;
}

function entryTime(value: string): string {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function postImageUrl(post: Entry): string | null {
  if (!post.image_path) return null;
  const { data } = supabase.storage
    .from("project-media")
    .getPublicUrl(post.image_path);
  return storedImageUrl(
    data.publicUrl,
    "project-media",
    post.author_id
  );
}

export default function CommunitySpacePage() {
  const { communityId } = useParams();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [community, setCommunity] = useState<Community | null>(
    null
  );
  const [members, setMembers] = useState<string[]>([]);
  const [names, setNames] = useState<Record<string, string>>(
    {}
  );
  const [posts, setPosts] = useState<Entry[]>([]);

  const [section, setSection] = useState<Section>("posts");
  const [status, setStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [postDraft, setPostDraft] = useState("");
  const [postImage, setPostImage] = useState<File | null>(null);
  const [messageDraft, setMessageDraft] = useState("");
  const postImageInputRef = useRef<HTMLInputElement>(null);
  const historyScope = communityId
    ? `${userId ?? "guest"}:${communityId}`
    : null;
  const {
    scrollRef: chatRef,
    onScroll: onChatScroll,
    beforePrepend
  } = useMessageScroll<HTMLUListElement>(historyScope);
  const isMember = Boolean(userId && members.includes(userId));

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [communityId]);

  const fetchMessagePage = useCallback(
    async (before?: HistoryMessage) => {
      const page = await loadMessagePage(
        supabase,
        {
          table: "community_messages",
          fields: "id,author_id,body,created_at",
          conversationColumn: "community_id",
          conversationId: communityId ?? "",
          parse: (row) => row as Entry
        },
        before
      );
      return page;
    },
    [communityId]
  );
  const messageHistory = useMessageHistory(
    historyScope,
    fetchMessagePage,
    beforePrepend
  );
  const {
    messages,
    refresh: loadMessages,
    upsert: upsertMessages,
    remove: removeMessage
  } = messageHistory;

  useEffect(() => {
    const authors = [
      ...new Set(messages.map((message) => message.author_id))
    ];
    if (!authors.length) return;
    let active = true;
    void (async () => {
      const { data: profiles } = await supabase
        .from("creator_profiles")
        .select("user_id,username")
        .in("user_id", authors);
      if (active && profiles)
        setNames((current) => ({
          ...current,
          ...Object.fromEntries(
            profiles.map((profile) => [
              profile.user_id,
              profile.username
            ])
          )
        }));
    })();
    return () => {
      active = false;
    };
  }, [messages]);

  const loadSpace = useCallback(async () => {
    if (!communityId) return;
    setStatus("loading");
    try {
      const [communityResult, memberResult, postResult] =
        await Promise.all([
          supabase
            .from("communities")
            .select("id,name,description,hobby,created_by")
            .eq("id", communityId)
            .maybeSingle(),
          supabase
            .from("community_memberships")
            .select("user_id")
            .eq("community_id", communityId),
          supabase
            .from("community_posts")
            .select("id,author_id,body,created_at,image_path")
            .eq("community_id", communityId)
            .order("created_at", { ascending: false })
            .limit(100)
        ]);
      if (
        communityResult.error ||
        memberResult.error ||
        postResult.error
      ) {
        throw new Error(
          communityResult.error?.message ??
            memberResult.error?.message ??
            postResult.error?.message
        );
      }
      const nextCommunity =
        communityResult.data as Community | null;
      const nextMembers = (memberResult.data ?? []).map(
        (row) => row.user_id as string
      );
      const nextPosts = (postResult.data ?? []) as Entry[];
      const authorIds = [
        ...new Set([
          ...nextMembers,
          ...nextPosts.map((post) => post.author_id),
          ...(nextCommunity?.created_by
            ? [nextCommunity.created_by]
            : [])
        ])
      ];
      if (authorIds.length) {
        const { data: profiles } = await supabase
          .from("creator_profiles")
          .select("user_id,username")
          .in("user_id", authorIds);
        setNames(
          Object.fromEntries(
            (profiles ?? []).map((profile) => [
              profile.user_id,
              profile.username
            ])
          )
        );
      } else {
        setNames({});
      }
      setCommunity(nextCommunity);
      setMembers(nextMembers);
      setPosts(nextPosts);
      await loadMessages();
      setStatus("ready");
    } catch {
      setNotice(
        "Could not load this community. Please try again later."
      );
      setStatus("error");
    }
  }, [communityId, loadMessages]);

  useEffect(() => {
    // Loading starts here and updates state when the database responds.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSpace();
  }, [loadSpace]);

  useEffect(() => {
    if (
      !communityId ||
      status !== "ready" ||
      section !== "chat"
    )
      return;
    const channel = supabase
      .channel(`community-messages:${communityId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "community_messages",
          filter: `community_id=eq.${communityId}`
        },
        () => {
          void loadMessages().catch(() =>
            setNotice("Could not refresh chat.")
          );
        }
      )
      .subscribe();
    // Refresh when the chat section opens, then subscribe to new messages.
    void loadMessages().catch(() =>
      setNotice("Could not refresh chat.")
    );
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadMessages().catch(() =>
          setNotice("Could not refresh chat.")
        );
      }
    }, 10000);
    return () => {
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [communityId, loadMessages, section, status]);

  async function toggleMembership() {
    if (!communityId || !userId || pending) return;
    setPending(true);
    setNotice("");
    try {
      const result = isMember
        ? await supabase
            .from("community_memberships")
            .delete()
            .eq("community_id", communityId)
            .eq("user_id", userId)
        : await supabase.from("community_memberships").insert({
            community_id: communityId,
            user_id: userId
          });
      if (result.error) throw new Error(result.error.message);
      setMembers((current) =>
        isMember
          ? current.filter((id) => id !== userId)
          : [...current, userId]
      );
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Could not update membership."
      );
    } finally {
      setPending(false);
    }
  }

  async function submitEntry(
    event: FormEvent<HTMLFormElement>,
    kind: "post" | "message"
  ) {
    event.preventDefault();
    if (!communityId || !userId || !isMember || pending) return;
    const body = (
      kind === "post" ? postDraft : messageDraft
    ).trim();
    const maxLength = kind === "post" ? 2000 : 1000;
    if (!body || body.length > maxLength) return;
    if (kind === "post" && postImage) {
      if (
        !["image/jpeg", "image/png", "image/webp"].includes(
          postImage.type
        )
      ) {
        setNotice("Choose a JPEG, PNG, or WebP image.");
        return;
      }
      if (postImage.size > 10 * 1024 * 1024) {
        setNotice("Choose an image smaller than 10 MB.");
        return;
      }
    }
    setPending(true);
    setNotice("");
    try {
      if (kind === "post" && postImage) {
        const { data: auth, error: authError } =
          await supabase.auth.getSession();
        if (
          authError ||
          !auth.session ||
          auth.session.user.id !== userId
        ) {
          throw new Error(
            "Your session changed. Please sign in again before posting."
          );
        }
        const post = await publishCommunityImagePost(
          communityId,
          body,
          postImage,
          auth.session.access_token
        );
        setPosts((current) => [post, ...current]);
        setPostDraft("");
        setPostImage(null);
        if (postImageInputRef.current)
          postImageInputRef.current.value = "";
        return;
      }
      const table =
        kind === "post"
          ? "community_posts"
          : "community_messages";
      const { data, error } = await supabase
        .from(table)
        .insert({
          community_id: communityId,
          author_id: userId,
          body
        })
        .select("id,author_id,body,created_at")
        .single();
      if (error || !data)
        throw new Error(error?.message ?? "Could not publish.");
      if (kind === "post") {
        setPosts((current) => [data as Entry, ...current]);
        setPostDraft("");
      } else {
        upsertMessages([data as Entry]);
        setMessageDraft("");
      }
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Could not publish."
      );
    } finally {
      setPending(false);
    }
  }

  async function deleteEntry(
    kind: "post" | "message",
    id: string
  ) {
    if (pending) return;
    setPending(true);
    setNotice("");
    try {
      const post =
        kind === "post"
          ? posts.find((item) => item.id === id)
          : null;
      if (post?.image_path) {
        const { data: auth, error: authError } =
          await supabase.auth.getSession();
        if (
          authError ||
          !auth.session ||
          auth.session.user.id !== userId
        ) {
          throw new Error(
            "Your session changed. Please sign in again."
          );
        }
        await deleteCommunityImagePost(
          id,
          auth.session.access_token
        );
        setPosts((current) =>
          current.filter((item) => item.id !== id)
        );
        return;
      }
      const table =
        kind === "post"
          ? "community_posts"
          : "community_messages";
      const { error } = await supabase
        .from(table)
        .delete()
        .eq("id", id);
      if (error) throw new Error(error.message);
      if (kind === "post")
        setPosts((current) =>
          current.filter((item) => item.id !== id)
        );
      else removeMessage(id);
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Could not delete this entry."
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <DashboardLayout>
      <main className="page-shell community-space">
        <Link
          className="community-space-back"
          to={userId ? "/community" : "/"}>
          ← All communities
        </Link>
        {status === "loading" && (
          <p role="status">Loading community…</p>
        )}
        {status === "error" && (
          <div role="alert" className="community-space-empty">
            <p>{notice || "Could not load this community."}</p>
            <button
              type="button"
              onClick={() => void loadSpace()}>
              Try again
            </button>
          </div>
        )}
        {status === "ready" && !community && (
          <div className="community-space-empty">
            <h1>Community not found</h1>
            <p>This community may have been removed.</p>
          </div>
        )}
        {status === "ready" && community && (
          <>
            <header className="community-space-hero">
              <div>
                <p className="eyebrow">
                  {community.hobby ?? "Community"}
                </p>
                <h1>{community.name}</h1>
                <p>
                  {community.description ||
                    "A place to share this side quest together."}
                </p>
                <span className="community-space-count">
                  {members.length}{" "}
                  {members.length === 1 ? "member" : "members"}
                </span>
              </div>
              {userId ? (
                <button
                  type="button"
                  className={
                    isMember
                      ? "secondary-button"
                      : "primary-button"
                  }
                  onClick={() => void toggleMembership()}
                  disabled={pending}>
                  {pending
                    ? "Please wait…"
                    : isMember
                      ? "Leave community"
                      : "Join community"}
                </button>
              ) : (
                <Link className="primary-button" to="/login">
                  Sign in to join
                </Link>
              )}
            </header>
            {notice && (
              <p
                role="alert"
                className="community-space-notice">
                {notice}
              </p>
            )}
            <nav
              className="community-space-tabs"
              aria-label="Community sections">
              {(["posts", "chat", "members"] as Section[]).map(
                (item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={section === item}
                    onClick={() => {
                      setSection(item);
                    }}>
                    {item === "posts"
                      ? "Posts"
                      : item === "chat"
                        ? "Chat"
                        : `Members (${members.length})`}
                  </button>
                )
              )}
            </nav>
            {section === "posts" && (
              <section
                className="community-space-panel community-space-panel--posts"
                aria-labelledby="community-posts-heading">
                <div className="community-space-heading">
                  <h2 id="community-posts-heading">
                    Community posts
                  </h2>
                  <p>
                    Ideas, progress, and questions from members.
                  </p>
                </div>
                {isMember ? (
                  <form
                    className="community-space-composer"
                    onSubmit={(event) =>
                      void submitEntry(event, "post")
                    }>
                    <label htmlFor="community-post-draft">
                      Share with the community
                    </label>
                    <textarea
                      id="community-post-draft"
                      value={postDraft}
                      onChange={(event) =>
                        setPostDraft(event.target.value)
                      }
                      maxLength={2000}
                      rows={4}
                      placeholder="What are you working on?"
                      required
                    />
                    <label htmlFor="community-post-image">
                      Image (optional)
                    </label>
                    <input
                      id="community-post-image"
                      ref={postImageInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(event) =>
                        setPostImage(
                          event.target.files?.[0] ?? null
                        )
                      }
                      disabled={pending}
                    />
                    {postImage && (
                      <span className="community-space-file-name">
                        {postImage.name}
                      </span>
                    )}
                    <button
                      type="submit"
                      disabled={pending || !postDraft.trim()}>
                      Publish post
                    </button>
                  </form>
                ) : (
                  <p className="community-space-join-hint">
                    Join this community to write a post.
                  </p>
                )}
                {posts.length === 0 ? (
                  <p className="community-space-empty">
                    No posts yet. Start the conversation.
                  </p>
                ) : (
                  <ul className="community-space-posts">
                    {posts.map((post) => (
                      <li key={post.id}>
                        <div className="community-space-entry-meta">
                          <strong>
                            {memberName(post.author_id, names)}
                          </strong>
                          <time dateTime={post.created_at}>
                            {entryTime(post.created_at)}
                          </time>
                        </div>
                        <p>{post.body}</p>
                        {postImageUrl(post) && (
                          <img
                            className="community-space-post-image"
                            src={
                              postImageUrl(post) ?? undefined
                            }
                            alt={`Image shared by ${memberName(post.author_id, names)}`}
                            loading="lazy"
                          />
                        )}
                        {post.author_id === userId && (
                          <button
                            type="button"
                            className="community-space-delete"
                            onClick={() =>
                              void deleteEntry("post", post.id)
                            }
                            disabled={pending}>
                            Delete post
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
            {section === "chat" && (
              <section
                className="community-space-panel"
                aria-labelledby="community-chat-heading">
                <div className="community-space-heading">
                  <h2 id="community-chat-heading">
                    Community chat
                  </h2>
                  <p>Catch up with the group in real time.</p>
                </div>
                <MessageHistoryControls {...messageHistory} />
                <ul
                  className="community-space-chat"
                  aria-live="polite"
                  ref={chatRef}
                  onScroll={onChatScroll}
                  aria-busy={messageHistory.loadingOlder}>
                  {messages.length === 0 && (
                    <li className="community-space-empty">
                      No messages yet.
                    </li>
                  )}
                  {messages.map((message) => (
                    <li
                      key={message.id}
                      data-message-id={message.id}>
                      <div className="community-space-entry-meta">
                        <strong>
                          {memberName(message.author_id, names)}
                        </strong>
                        <time dateTime={message.created_at}>
                          {entryTime(message.created_at)}
                        </time>
                      </div>
                      <p>{message.body}</p>
                      {message.author_id === userId && (
                        <button
                          type="button"
                          className="community-space-delete"
                          onClick={() =>
                            void deleteEntry(
                              "message",
                              message.id
                            )
                          }
                          disabled={pending}>
                          Delete message
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {isMember ? (
                  <form
                    className="community-space-composer"
                    onSubmit={(event) =>
                      void submitEntry(event, "message")
                    }>
                    <label htmlFor="community-message-draft">
                      Message the community
                    </label>
                    <textarea
                      id="community-message-draft"
                      value={messageDraft}
                      onChange={(event) =>
                        setMessageDraft(event.target.value)
                      }
                      maxLength={1000}
                      rows={2}
                      placeholder="Say hello…"
                      required
                    />
                    <button
                      type="submit"
                      disabled={
                        pending || !messageDraft.trim()
                      }>
                      Send message
                    </button>
                  </form>
                ) : (
                  <p className="community-space-join-hint">
                    Join this community to send messages.
                  </p>
                )}
              </section>
            )}
            {section === "members" && (
              <section
                className="community-space-panel"
                aria-labelledby="community-members-heading">
                <div className="community-space-heading">
                  <h2 id="community-members-heading">
                    People in this community
                  </h2>
                  <p>
                    Meet the people sharing this side quest.
                  </p>
                </div>
                {members.length === 0 ? (
                  <p className="community-space-empty">
                    No members yet.
                  </p>
                ) : (
                  <ul className="community-space-members">
                    {members.map((id) => (
                      <li key={id}>
                        <span
                          className="community-space-avatar"
                          aria-hidden="true">
                          {memberName(id, names)
                            .slice(0, 1)
                            .toUpperCase()}
                        </span>
                        <div>
                          <strong>
                            {memberName(id, names)}
                          </strong>
                          {id === community.created_by && (
                            <span>Creator</span>
                          )}
                        </div>
                        {userId && (
                          <Link to={`/profile/${id}`}>
                            View profile
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </DashboardLayout>
  );
}
