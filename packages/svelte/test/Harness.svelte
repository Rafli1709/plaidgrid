<!-- SPDX-License-Identifier: MIT -->
<!-- The component under test, with its props held as state so a test can change them. -->
<script>
  import PlaidTable from '../src/PlaidTable.svelte';
  let { start, snippets = true, inner = $bindable() } = $props();
  // the props it starts with; later ones come through set()
  // svelte-ignore state_referenced_locally
  let settings = $state(start);
  let mark = $state('!');
  export function set(next) {
    settings = { ...settings, ...next };
  }
  export function setMark(next) {
    mark = next;
  }
  export function rows() {
    return settings.rows;
  }
</script>

{#if snippets}
  <PlaidTable bind:this={inner} {...settings}>
    {#snippet cell_name({ row })}<strong>{row.name}{mark}</strong>{/snippet}
  </PlaidTable>
{:else}
  <PlaidTable bind:this={inner} {...settings} />
{/if}
