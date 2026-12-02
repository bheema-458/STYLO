
import os
import django
from pathlib import Path
from django.core.files import File
from django.core.files.storage import default_storage

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
django.setup()

from django.conf import settings
from products.models import ProductImage

media_folder = Path(settings.MEDIA_ROOT) / "products"

for item in ProductImage.objects.all():

    image_name = item.image.name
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

        print("UPLOADED:", image_name)
        print("SAVED NAME:", saved_name)

    except Exception as error:
        print("UPLOAD FAILED:", image_name, error)
