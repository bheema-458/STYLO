
import os
import django
from pathlib import Path
from django.core.files import File
from django.core.files.storage import default_storage

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
django.setup()

from django.conf import settings
from django.apps import apps

# Find Category model
Category = next(
    (
        model
        for model in apps.get_models()
        if model.__name__.lower() == "category"
    ),
    None
)

if Category is None:
    raise Exception("Category model not found!")

# Find category image field
image_field = None

for field_name in ["image", "category_image"]:
    try:
        field = Category._meta.get_field(field_name)
        if hasattr(field, "upload_to"):
            image_field = field_name
            break
    except Exception:
        continue

if image_field is None:
    raise Exception("Category image field not found!")

media_folder = Path(settings.MEDIA_ROOT) / "categories"

print("CATEGORY MODEL:", Category.__name__)
print("IMAGE FIELD:", image_field)

for category in Category.objects.all():

    image = getattr(category, image_field)

    if not image:
        print("NO IMAGE:", category.name)
        continue

    image_name = image.name
    local_path = media_folder / Path(image_name).name

    if not local_path.is_file():
        print("LOCAL FILE MISSING:", image_name)
        continue

    try:
        with local_path.open("rb") as file:
            saved_name = default_storage.save(
                image_name,
                File(file, name=local_path.name)
            )

        setattr(category, image_field, saved_name)
        category.save(update_fields=[image_field])

        print("UPLOADED:", category.name)
        print("SAVED NAME:", saved_name)

    except Exception as error:
        print("UPLOAD FAILED:", category.name, error)

print("CATEGORY IMAGE UPLOAD COMPLETED!")
