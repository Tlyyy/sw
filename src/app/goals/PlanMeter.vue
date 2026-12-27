<script setup lang="ts">
defineProps<{ percent: number }>();
</script>

<template>
  <span class="meter">
    <span class="track" aria-hidden="true"><span :style="{ width: percent + '%' }"></span></span>
    <span>{{ percent }}%</span>
  </span>
</template>

<style scoped>
.meter {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 9px;
  font-size: 14px;
  font-weight: 650;
  color: var(--accent);
  min-width: 113px;
}
.track {
  display: block;
  flex: 1;
  height: 7px;
  background: var(--track);
  border-radius: 6px;
  overflow: hidden;
}
.track span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--accent);
  transition: width 180ms ease;
}
.meter > span:last-child {
  min-width: 4ch;
  text-align: right;
}
@media (min-width: 1081px) {
  .meter {
    min-width: clamp(130px, 10vw, 240px);
    font-size: 1rem;
  }
  .track {
    height: 0.55rem;
  }
}
@media (max-width: 600px) {
  .meter {
    min-width: 82px;
    font-size: 13px;
    gap: 5px;
  }
}
</style>
