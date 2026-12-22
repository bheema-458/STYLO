
import os
import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
django.setup()

from products.models import ProductImage

uploaded_names = {
    "jeweld.png": "media/products/jeweld_eipnjb",
    "baga.png": "media/products/baga_kp89v5",
    "modestd.png": "media/products/modestd_uowh1l",
    "partyc.png": "media/products/partyc_q0em9v",
    "etnicc.png": "media/products/etnicc_pd2pug",
    "partya.png": "media/products/partya_z5okjx",
    "ethnicf.png": "media/products/ethnicf_emyo4r",
    "royal-photography-56zMvTb2VTs-unsplash.jpg": "media/products/royal-photography-56zMvTb2VTs-unsplash_ulalem",
    "bulbul-ahmed-UybW3XFh1mQ-unsplash.jpg": "media/products/bulbul-ahmed-UybW3XFh1mQ-unsplash_lvgvhd",
}

for item in ProductImage.objects.all():
    old_name = item.image.name.split("/")[-1]

    if old_name not in uploaded_names:
        continue

    new_name = uploaded_names[old_name]

    ProductImage.objects.filter(pk=item.pk).update(
        image=new_name
    )

    print("UPDATED:", old_name, "->", new_name)

print("IMAGE DATABASE UPDATE COMPLETED")