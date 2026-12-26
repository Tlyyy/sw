<script setup lang="ts">
import { publicAsset } from "../../utils/publicAsset";
import { imagesOf, type Asset } from "./archive";
defineProps<{ asset: Asset }>();
</script>

<template>
  <span class="portrait" :class="{ gear: 'gem' in asset }" aria-hidden="true">
    <img :src="publicAsset(imagesOf(asset)[0].sourcePath)" alt="" loading="lazy" decoding="async" />
  </span>
</template>

<style scoped>
.portrait {
  display: block;
  position: relative;
  width: var(--portrait, 50px);
  aspect-ratio: 1;
  flex: none;
  overflow: hidden;
  border-radius: 50%;
  background: var(--soft);
}
.portrait img {
  position: absolute;
  max-width: none;
  width: 452%;
  height: auto;
  top: -23%;
  left: -5%;
}
.portrait.gear {
  border-radius: 12px;
}
.portrait.gear img {
  width: 1000%;
  top: -82%;
  left: -384%;
}
</style>
