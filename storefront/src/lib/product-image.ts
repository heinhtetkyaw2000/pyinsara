const PRODUCT_IMAGES: Record<string, string> = {
  "ငရုတ်သီးအကျက်မှုန့်": "/products/chili-roasted.jpg",
  "ငရုတ်သီးအကြမ်းဖက်": "/products/chili-coarse.jpg",
  "ငရုတ်သီးအကြမ်းမှုန့်": "/products/chili-coarse.jpg",
  "ခွဲခြမ်းမှုန့်": "/products/chili-coarse.jpg",
  "ငရုတ်ကောင်းမှုန့်": "/products/black-pepper.jpg",
  "ဟင်းခတ်မဆလာ": "/products/masala.jpg",
  "နံနံစေ့မှုန့်": "/products/coriander.jpg",
  "ပဲအကျက်မှုန့်": "/products/chickpea-flour.jpg",
  "ကုလားပဲမှုန့်": "/products/chickpea-flour.jpg",
  "ပဲစိမ်းမှုန့်": "/products/pea-flour.jpg",
  "ဘယာကြော်မှုန့်": "/products/fritter-flour.jpg",
  "ဆန်လှော်မှုန့်": "/products/roasted-rice.jpg",
  "ပုစွန်ခြောက်မှုန့်": "/products/dried-shrimp.jpg",
  "ငါးခြောက်မှုန့်": "/products/dried-fish.jpg",
  "ပြောင်းဖူးကော်မှုန့်": "/products/corn-starch.jpg",
  "ငရုတ်သီးအစိမ်းမှုန့်": "/products/chili-green.jpg",
  "ငရုတ်သီးအရောင်တင်မှုန့်": "/products/chili-color.jpg",
  "နနွင်းမှုန့်": "/products/turmeric.jpg",
};

export const POWDER_CATEGORY = "အမှုန့်စုံ";

export function isPowderProduct(name?: string | null): boolean {
  if (!name) return false;
  const clean = name.trim();
  return Object.keys(PRODUCT_IMAGES).some((key) => clean.includes(key));
}

export function productImage(
  name?: string | null,
  imageUrl?: string | null
): string | null {
  if (imageUrl) return imageUrl;
  if (!name) return null;
  const clean = name.trim();
  if (PRODUCT_IMAGES[clean]) return PRODUCT_IMAGES[clean];
  for (const [key, value] of Object.entries(PRODUCT_IMAGES)) {
    if (clean.includes(key)) return value;
  }
  return null;
}
