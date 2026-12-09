import io
import logging
import os
import secrets
from pathlib import Path
from urllib.parse import unquote, urlparse
from uuid import UUID, uuid4
from typing import Literal

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, ImageOps, UnidentifiedImageError
from supabase import AuthApiError, ClientOptions, PostgrestAPIError, create_client
from pydantic import BaseModel, Field
from notification_emails import notification_email_lifespan, process_notification_jobs

load_dotenv(Path(__file__).with_name(".env"))

app = FastAPI(lifespan=notification_email_lifespan)


@app.get("/api/cron/notifications")
@app.post("/api/cron/notifications")
def notification_jobs(authorization: str | None = Header(default=None)):
    expected = os.getenv("CRON_SECRET", "")
    if not expected:
        raise HTTPException(503, "Notification scheduling is not configured.")
    if not authorization or not secrets.compare_digest(authorization, f"Bearer {expected}"):
        raise HTTPException(401, "Unauthorized scheduler request.")
    try:
        return process_notification_jobs()
    except Exception as exc:
        logging.error("Notification processing failed (%s).", type(exc).__name__)
        raise HTTPException(503, "Notification processing is unavailable. Please retry.") from exc


frontend_origins = [
    origin.strip()
    for origin in os.getenv("SIDEQUEST_FRONTEND_ORIGINS", "").split(",")
    if origin.strip()
]
if frontend_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=frontend_origins,
        allow_methods=["POST", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 25_000_000


def decoded_jpeg(attachment: UploadFile, max_bytes: int, dimensions: tuple[int, int]):
    original = attachment.file.read(max_bytes + 1)
    if not original or len(original) > max_bytes:
        raise HTTPException(status_code=413, detail="Image file is too large.")
    try:
        with Image.open(io.BytesIO(original)) as source:
            # iPhone JPEGs with MPF metadata may be reported by Pillow as MPO.
            if source.format not in {"JPEG", "MPO", "PNG", "WEBP"}:
                raise HTTPException(status_code=400, detail="Choose a JPG, PNG, or WebP image.")
            if source.width * source.height > Image.MAX_IMAGE_PIXELS:
                raise HTTPException(status_code=413, detail="Image dimensions are too large.")
            image = ImageOps.exif_transpose(source)
            image.load()
        image.thumbnail(dimensions)
        if image.mode in {"RGBA", "LA"} or "transparency" in image.info:
            background = Image.new("RGBA", image.size, "white")
            image = Image.alpha_composite(background, image.convert("RGBA"))
        output = io.BytesIO()
        image.convert("RGB").save(output, format="JPEG", quality=80, optimize=True)
        data = output.getvalue()
        if len(data) > max_bytes:
            raise HTTPException(status_code=413, detail="Image file is too large.")
        return data
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise HTTPException(status_code=400, detail="Choose a valid image.") from exc


def authenticated_client(authorization: str | None):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Sign in before posting.")
    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(status_code=401, detail="Sign in before posting.")

    url = os.getenv("SUPABASE_URL")
    # SUPABASE_SECRET_KEY remains supported for existing installations.
    key = os.getenv("SUPABASE_KEY") or os.getenv("SUPABASE_SECRET_KEY")
    if not url or not key:
        raise HTTPException(
            status_code=503, detail="Posting is not configured on the server."
        )

    try:
        # get_user(token) only validates identity. Every subsequent request must
        # also carry the user's JWT so storage and database RLS see the owner.
        supabase = create_client(
            url,
            key,
            options=ClientOptions(
                headers={"Authorization": f"Bearer {token}"},
                persist_session=False,
                auto_refresh_token=False,
            ),
        )
    except Exception as exc:
        logging.exception("Could not initialize the posting client")
        raise HTTPException(
            status_code=503, detail="Posting is not configured on the server."
        ) from exc

    try:
        response = supabase.auth.get_user(token)
        user = response.user if response else None
    except AuthApiError as exc:
        if exc.message.strip().lower() == "invalid api key":
            logging.error("Supabase rejected the server API key")
            raise HTTPException(
                status_code=503,
                detail="Posting is not configured correctly on the server. Please contact support.",
            ) from exc
        if exc.status in (401, 403):
            raise HTTPException(
                status_code=401, detail="Your session expired. Please sign in again."
            ) from exc
        logging.error("Supabase authentication service could not verify the session")
        raise HTTPException(
            status_code=503,
            detail="Could not verify your sign-in right now. Please try again shortly.",
        ) from exc
    except Exception as exc:
        logging.error("Could not reach or read the Supabase authentication service")
        raise HTTPException(
            status_code=503,
            detail="Could not verify your sign-in right now. Please try again shortly.",
        ) from exc
    if not user:
        raise HTTPException(status_code=401, detail="Please sign in again.")
    return supabase, user


def trusted_storage_client():
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SECRET_KEY")
    if not url or not key:
        raise HTTPException(503, "Image storage is not configured on the server.")
    return create_client(url, key)


def check_upload_quota(client, bucket: str):
    try:
        result = client.rpc("storage_upload_within_quota", {
            "target_bucket": bucket,
        }).execute()
    except Exception as exc:
        logging.exception("Could not check image quota")
        raise HTTPException(502, "Could not check your upload limit. Try again.") from exc
    if result.data is not True:
        raise HTTPException(429, "Image upload limit reached. Try again later.")


class CollaborationRequestBody(BaseModel):
    message: str = Field(min_length=1, max_length=1000)


class CollaborationResponseBody(BaseModel):
    status: Literal["accepted", "declined"]


def collaboration_rpc(authorization, function, params):
    client, _user = authenticated_client(authorization)
    try:
        result = client.rpc(function, params).execute()
    except PostgrestAPIError as exc:
        if exc.code == "42501":
            raise HTTPException(403, "You do not have permission for this collaboration request.") from exc
        if exc.code == "22023":
            raise HTTPException(400, exc.message) from exc
        logging.exception("Could not save collaboration request")
        raise HTTPException(502, "Could not save the request. Please try again.") from exc
    except Exception as exc:
        logging.exception("Collaboration service unavailable")
        raise HTTPException(502, "Could not reach the collaboration service. Please try again.") from exc
    if not isinstance(result.data, dict) or not result.data.get("id"):
        raise HTTPException(502, "The server did not confirm the request. Refresh before retrying.")
    return {"request": result.data}


@app.post("/api/projects/{project_id}/collaboration-requests")
def request_collaboration(
    project_id: UUID,
    body: CollaborationRequestBody,
    authorization: str | None = Header(default=None),
):
    if not body.message.strip():
        raise HTTPException(400, "Write a short message about how you can help.")
    return collaboration_rpc(authorization, "request_project_collaboration", {
        "p_project_id": str(project_id), "p_message": body.message.strip(),
    })


@app.post("/api/collaboration-requests/{request_id}/response")
def respond_to_collaboration(
    request_id: UUID,
    body: CollaborationResponseBody,
    authorization: str | None = Header(default=None),
):
    return collaboration_rpc(authorization, "respond_to_collaboration_request", {
        "p_request_id": str(request_id), "p_status": body.status,
    })


def save_project_like(project_id: UUID, liked: bool, authorization: str | None):
    client, _user = authenticated_client(authorization)
    try:
        result = client.rpc("set_project_like", {
            "p_project_id": str(project_id), "p_liked": liked,
        }).execute()
    except PostgrestAPIError as exc:
        if exc.code == "42501":
            raise HTTPException(403, "This project is unavailable or you cannot like it.") from exc
        logging.exception("Could not save project like")
        raise HTTPException(502, "Could not save your like. Please try again.") from exc
    except Exception as exc:
        logging.exception("Like service unavailable")
        raise HTTPException(502, "Could not save your like. Please try again.") from exc
    data = result.data
    if (not isinstance(data, dict) or data.get("project_id") != str(project_id)
            or data.get("liked") is not liked
            or type(data.get("like_count")) is not int or data["like_count"] < 0):
        raise HTTPException(502, "The server did not confirm your like. Refresh before retrying.")
    return data


@app.post("/api/projects/{project_id}/like")
def like_project(project_id: UUID, authorization: str | None = Header(default=None)):
    return save_project_like(project_id, True, authorization)


@app.delete("/api/projects/{project_id}/like")
def unlike_project(project_id: UUID, authorization: str | None = Header(default=None)):
    return save_project_like(project_id, False, authorization)


class ProjectUpdate(BaseModel):
    title: str
    description: str | None = None
    beginner_friendly: bool = False
    skill_level: Literal["Beginner", "Intermediate", "Advanced", "Expert"] | None = None
    hobby: str | None = None


class AccountDeletion(BaseModel):
    password: str


def list_storage_entries(storage, folder: str):
    """List every direct child before deleting anything in this folder."""
    entries = []
    offset = 0
    while True:
        page = storage.list(folder, {"limit": 100, "offset": offset})
        entries.extend(page)
        if len(page) < 100:
            return entries
        offset += len(page)


def remove_storage_folder(storage, folder: str):
    """Remove files through Storage so the underlying objects are deleted."""
    while True:
        paths = [
            f"{folder}/{entry['name']}"
            for entry in storage.list(folder, {"limit": 100, "offset": 0})
            if entry.get("id") and entry.get("name")
        ]
        if not paths:
            return
        storage.remove(paths)


@app.delete("/api/account")
def delete_account(
    request: AccountDeletion,
    authorization: str | None = Header(default=None),
):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Sign in to delete your account.")

    token = authorization.removeprefix("Bearer ").strip()
    if not token or not request.password:
        raise HTTPException(status_code=400, detail="Enter your current password.")

    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SECRET_KEY")
    if not url or not key:
        raise HTTPException(status_code=503, detail="Account deletion is unavailable.")

    admin = create_client(url, key)
    try:
        user = admin.auth.get_user(token).user
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Sign in again.") from exc
    if not user or not user.email:
        raise HTTPException(status_code=401, detail="Sign in again.")

    # Use a separate client so password verification cannot replace the admin
    # client's service-role session before the privileged deletion call.
    verifier = create_client(url, key)
    try:
        verified = verifier.auth.sign_in_with_password(
            {"email": user.email, "password": request.password}
        )
    except Exception as exc:
        raise HTTPException(status_code=403, detail="Incorrect password.") from exc
    if not verified.user or verified.user.id != user.id:
        raise HTTPException(status_code=403, detail="Incorrect password.")

    try:
        remove_storage_folder(
            admin.storage.from_(os.getenv("SUPABASE_STORAGE_BUCKET", "project-media")),
            f"images/{user.id}",
        )
        remove_storage_folder(admin.storage.from_("creator-avatars"), str(user.id))
        dm_storage = admin.storage.from_("dm-images")
        # DM objects are stored as <room>/<sender>/<file>. A user can have
        # uploads in many rooms, including uploads never attached to a message.
        for room in list_storage_entries(dm_storage, ""):
            room_name = room.get("name")
            if room_name and not room.get("id"):
                remove_storage_folder(dm_storage, f"{room_name}/{user.id}")
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail="Could not remove your uploaded files. Your account was not deleted.",
        ) from exc

    try:
        admin.auth.admin.delete_user(str(user.id))
    except Exception as exc:
        logging.exception("Account deletion failed for user %s", user.id)
        raise HTTPException(
            status_code=502,
            detail="Could not delete your account. Your uploaded files may have been removed.",
        ) from exc

    return {"deleted": True}


@app.post("/api/images/avatar")
def upload_avatar(
    attachment: UploadFile = File(...),
    authorization: str | None = Header(default=None),
):
    client, user = authenticated_client(authorization)
    data = decoded_jpeg(attachment, 2 * 1024 * 1024, (512, 512))
    check_upload_quota(client, "creator-avatars")
    path = f"{user.id}/{uuid4()}.jpg"
    try:
        storage = trusted_storage_client().storage.from_("creator-avatars")
        storage.upload(path=path, file=data, file_options={"content-type": "image/jpeg"})
    except Exception as exc:
        logging.exception("Avatar upload failed")
        raise HTTPException(502, "Could not upload the avatar.") from exc
    return {"path": path, "url": storage.get_public_url(path)}


@app.post("/api/images/dm/{room_id}")
def upload_dm_image(
    room_id: UUID,
    attachment: UploadFile = File(...),
    authorization: str | None = Header(default=None),
):
    client, user = authenticated_client(authorization)
    try:
        membership = client.table("room_participants").select("room_id") \
            .eq("room_id", str(room_id)).eq("user_id", str(user.id)).limit(1).execute()
    except Exception as exc:
        logging.exception("Could not verify DM room membership")
        raise HTTPException(502, "Could not verify conversation access.") from exc
    if not membership.data:
        raise HTTPException(403, "You are not in this conversation.")
    data = decoded_jpeg(attachment, MAX_UPLOAD_BYTES, (1920, 1920))
    check_upload_quota(client, "dm-images")
    path = f"{room_id}/{user.id}/{uuid4()}.jpg"
    try:
        trusted_storage_client().storage.from_("dm-images").upload(
            path=path, file=data, file_options={"content-type": "image/jpeg"}
        )
    except Exception as exc:
        logging.exception("DM image upload failed")
        raise HTTPException(502, "Could not upload the photo to this conversation.") from exc
    return {"path": path}


@app.post("/api/community/{community_id}/posts/image")
def create_community_image_post(
    community_id: UUID,
    body: str = Form(...),
    attachment: UploadFile = File(...),
    authorization: str | None = Header(default=None),
):
    body = body.strip()
    if not body or len(body) > 2000:
        raise HTTPException(400, "Write a post of up to 2,000 characters.")
    client, user = authenticated_client(authorization)
    try:
        membership = (client.table("community_memberships")
                      .select("user_id")
                      .eq("community_id", str(community_id))
                      .eq("user_id", str(user.id)).limit(1).execute())
    except Exception as exc:
        logging.exception("Could not check community membership")
        raise HTTPException(502, "Could not check community membership.") from exc
    if not membership.data:
        raise HTTPException(403, "Join this community before posting.")

    image = decoded_jpeg(attachment, MAX_UPLOAD_BYTES, (1920, 1920))
    bucket = os.getenv("SUPABASE_STORAGE_BUCKET", "project-media")
    check_upload_quota(client, bucket)
    path = f"images/{user.id}/{uuid4().hex}.jpg"
    storage = trusted_storage_client().storage.from_(bucket)
    try:
        storage.upload(path=path, file=image, file_options={"content-type": "image/jpeg"})
    except Exception as exc:
        logging.exception("Community image upload failed")
        raise HTTPException(502, "Could not upload the image.") from exc

    try:
        result = client.table("community_posts").insert({
            "community_id": str(community_id),
            "author_id": str(user.id),
            "body": body,
            "image_path": path,
        }).execute()
        if not result.data:
            raise RuntimeError("The database did not confirm the post.")
    except Exception as exc:
        try:
            storage.remove([path])
        except Exception:
            logging.exception("Could not clean up failed community image upload")
        logging.exception("Community image post failed")
        raise HTTPException(502, "Could not publish the community post.") from exc
    return result.data[0]


@app.delete("/api/community/posts/{post_id}/image")
def delete_community_image_post(
    post_id: UUID,
    authorization: str | None = Header(default=None),
):
    client, user = authenticated_client(authorization)
    try:
        rows = (client.table("community_posts")
                .select("id,author_id,image_path")
                .eq("id", str(post_id)).limit(1).execute().data)
    except Exception as exc:
        raise HTTPException(502, "Could not find the community post.") from exc
    if not rows or rows[0]["author_id"] != str(user.id) or not rows[0]["image_path"]:
        raise HTTPException(404, "Image post not found.")
    path = rows[0]["image_path"]
    if not path.startswith(f"images/{user.id}/"):
        raise HTTPException(400, "Invalid post image path.")
    try:
        deleted = (client.table("community_posts").delete()
                   .eq("id", str(post_id)).eq("author_id", str(user.id))
                   .select("id").execute().data)
    except Exception as exc:
        raise HTTPException(502, "Could not delete the community post.") from exc
    if not deleted:
        raise HTTPException(404, "Image post not found.")
    try:
        trusted_storage_client().storage.from_(
            os.getenv("SUPABASE_STORAGE_BUCKET", "project-media")
        ).remove([path])
    except Exception:
        logging.exception("Community post deleted, but image cleanup failed")
        return {"deleted": True, "media_cleanup": False}
    return {"deleted": True, "media_cleanup": True}


@app.post("/api/upload")
def upload(
    attachment: UploadFile = File(...),
    title: str = Form(...),
    description: str = Form(""),
    hobby: str = Form(...),
    looking_for_collaborators: bool = Form(False),
    beginner_friendly: bool = Form(False),
    skill_level: str = Form(""),
    authorization: str | None = Header(default=None),
):

    title = title.strip()
    description = description.strip()

    #no title or title too long
    if not title or len(title) > 200:
        raise HTTPException(status_code=400, detail="err: must be 1 to 200 characters.")
    skill_level = skill_level.strip()
    hobby = hobby.strip()
    if not hobby or len(hobby) > 60:
        raise HTTPException(status_code=400, detail="Choose a hobby for your project.")
    if skill_level and skill_level not in {"Beginner", "Intermediate", "Advanced", "Expert"}:
        raise HTTPException(status_code=400, detail="Choose a valid experience level.")

    supabase, user = authenticated_client(authorization)

    try:
        category = supabase.table("hobby_categories").select("id").eq("id", hobby).limit(1).execute()
    except Exception as exc:
        logging.exception("Could not validate project hobby")
        raise HTTPException(status_code=502, detail="Could not check the hobby. Please try again.") from exc
    if not category.data:
        raise HTTPException(status_code=400, detail="Choose an available hobby.")

    check_upload_quota(supabase, "project-media")

    original = attachment.file.read(MAX_UPLOAD_BYTES + 1)

    #if file size is too large, error out
    if len(original) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="image file toooo large")

    #try to open file, if file isn't a proper file format, error out, elif it's pixel size is too large, error out
    try:
        with Image.open(io.BytesIO(original)) as source:

            if source.format not in {"JPEG", "PNG", "WEBP"}:
                raise HTTPException(status_code=400, detail="choose the right type of image")

            if source.width * source.height > Image.MAX_IMAGE_PIXELS:
                raise HTTPException(status_code=413, detail="image toooo large")

            image = ImageOps.exif_transpose(source)

        image.thumbnail((1920, 1080))

        if image.mode in {"RGBA", "LA"} or "transparency" in image.info:
            background = Image.new("RGBA", image.size, "white")
            image = Image.alpha_composite(background, image.convert("RGBA"))

        output = io.BytesIO()
        image.convert("RGB").save(output, format="JPEG", quality=80, optimize=True)

    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise HTTPException(status_code=400, detail="this is NOT an image") from exc

    bucket = os.getenv("SUPABASE_STORAGE_BUCKET", "project-media")
    path = f"images/{user.id}/{uuid4().hex}.jpg"
    storage = trusted_storage_client().storage.from_(bucket)

    #actual supabase insertion time, try uploading file into our storage, else err if didn't work
    try:
        storage.upload(
            path=path,
            file=output.getvalue(),
            file_options={"content-type": "image/jpeg"},
        )

    except Exception as exc:
        logging.exception("Project image upload failed")
        raise HTTPException(
            status_code=502, detail="Could not upload the image. Please try again."
        ) from exc

    public_url = storage.get_public_url(path)

    #then add the resulting url into a table, which holds their title and description
    try:
        result = supabase.table("projects").insert(
            {
                "author_id": str(user.id),
                "title": title,
                "description": description or None,
                "hobby": hobby,
                "media_urls": [public_url],
                "looking_for_collaborators": looking_for_collaborators,
                "beginner_friendly": beginner_friendly,
                "skill_level": skill_level or None,
            }
        ).execute()

        if not result.data:
            raise RuntimeError("nope")

    except Exception as exc:
        logging.exception("Project save failed")
        try:
            storage.remove([path])

        except Exception:
            logging.exception("Could not clean up image after project save failed")
        if isinstance(exc, PostgrestAPIError) and exc.code == "42501":
            raise HTTPException(
                status_code=403,
                detail="Your account does not have permission to save posts. Please contact support.",
            ) from exc
        raise HTTPException(
            status_code=502, detail="Could not save your post. Please try again."
        ) from exc

    return {"project": result.data[0]}


@app.patch("/api/upload")
def update_upload(
    id: UUID,
    project: ProjectUpdate,
    authorization: str | None = Header(default=None),
):
    client, user = authenticated_client(authorization)
    title = project.title.strip()
    if not title or len(title) > 200:
        raise HTTPException(status_code=400, detail="Title must be 1 to 200 characters.")
    description = project.description.strip() if project.description else None
    changes = {"title": title, "description": description or None}
    if "beginner_friendly" in project.model_fields_set:
        changes["beginner_friendly"] = project.beginner_friendly
    if "skill_level" in project.model_fields_set:
        changes["skill_level"] = project.skill_level
    if "hobby" in project.model_fields_set:
        changes["hobby"] = project.hobby
    # The owner or a user granted edit access may update; the database decides.
    try:
        result = client.rpc("update_project_details", {
            "p_project_id": str(id), "p_changes": changes,
        }).execute()
    except PostgrestAPIError as exc:
        if exc.code == "42501":
            raise HTTPException(status_code=403, detail="You do not have permission to edit this post.") from exc
        if exc.code == "22023":
            raise HTTPException(status_code=400, detail=exc.message) from exc
        raise HTTPException(status_code=502, detail="Could not update post.") from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Could not update post.") from exc
    if not isinstance(result.data, dict) or result.data.get("id") != str(id):
        raise HTTPException(status_code=404, detail="Post not found.")
    return {"project": result.data}


class EditAccessBody(BaseModel):
    user_id: UUID


def edit_access_rpc(authorization, function, params):
    client, _user = authenticated_client(authorization)
    try:
        result = client.rpc(function, params).execute()
    except PostgrestAPIError as exc:
        if exc.code == "42501":
            raise HTTPException(403, "Only the owner can manage edit access.") from exc
        if exc.code == "22023":
            raise HTTPException(400, exc.message) from exc
        logging.exception("Could not change edit access")
        raise HTTPException(502, "Could not update edit access. Please try again.") from exc
    except Exception as exc:
        logging.exception("Edit access service unavailable")
        raise HTTPException(502, "Could not update edit access. Please try again.") from exc
    return result.data


def set_edit_access(target_type, target_id, user_id, allowed, authorization):
    data = edit_access_rpc(authorization, "set_edit_access", {
        "p_target_type": target_type, "p_target_id": str(target_id),
        "p_user_id": str(user_id), "p_allowed": allowed,
    })
    if not isinstance(data, dict) or data.get("allowed") is not allowed:
        raise HTTPException(502, "The server did not confirm the change. Refresh before retrying.")
    return data


@app.get("/api/{target_type}s/{target_id}/editors")
def list_editors(target_type: Literal["project", "sidequest"], target_id: UUID,
                 authorization: str | None = Header(default=None)):
    data = edit_access_rpc(authorization, "list_edit_access", {
        "p_target_type": target_type, "p_target_id": str(target_id),
    })
    return {"editors": data if isinstance(data, list) else []}


@app.put("/api/{target_type}s/{target_id}/editors")
def grant_editor(target_type: Literal["project", "sidequest"], target_id: UUID,
                 body: EditAccessBody, authorization: str | None = Header(default=None)):
    return set_edit_access(target_type, target_id, body.user_id, True, authorization)


@app.delete("/api/{target_type}s/{target_id}/editors/{user_id}")
def revoke_editor(target_type: Literal["project", "sidequest"], target_id: UUID,
                  user_id: UUID, authorization: str | None = Header(default=None)):
    return set_edit_access(target_type, target_id, user_id, False, authorization)


@app.delete("/api/upload")
def delete_upload(id: UUID, authorization: str | None = Header(default=None)):
    supabase, user = authenticated_client(authorization)
    url = os.environ["SUPABASE_URL"]
    try:
        rows = (
            supabase.table("projects")
            .select("id,author_id,media_urls")
            .eq("id", str(id))
            .limit(1)
            .execute()
            .data
        )

    #cant find the post
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Could not find post.") from exc

    if not rows or rows[0]["author_id"] != str(user.id):
        raise HTTPException(status_code=404, detail="Post not found.")

    project = rows[0]

    #try deleting the post, if not error
    try:
        result = (
            supabase.table("projects")
            .delete()
            .eq("id", str(id))
            .eq("author_id", str(user.id))
            .select("id")
            .execute()
        )

        if not result.data:
            raise HTTPException(status_code=404, detail="Post not found.")

    except HTTPException:
        raise

    except Exception as exc:
        raise HTTPException(status_code=502, detail="Could not delete post.") from exc

    bucket = os.getenv("SUPABASE_STORAGE_BUCKET", "project-media")
    prefix = f"/storage/v1/object/public/{bucket}/"
    owner_prefix = f"images/{user.id}/"
    storage_paths = []

    #asking supabase to remove the post image from the storage
    for media_url in project.get("media_urls") or []:
        parsed = urlparse(media_url)
        path = unquote(parsed.path)

        if parsed.netloc == urlparse(url).netloc and path.startswith(prefix):
            object_path = path[len(prefix):]
            if object_path.startswith(owner_prefix):
                storage_paths.append(object_path)

    if storage_paths:

        try:
            trusted_storage_client().storage.from_(bucket).remove(storage_paths)

        except Exception:
            logging.exception("Post %s was deleted, but image cleanup failed", id)
            return {"deleted": True, "media_cleanup": False}

    return {"deleted": True, "media_cleanup": True}
