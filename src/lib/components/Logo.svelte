<script lang="ts">
	let { compact = false }: { compact?: boolean } = $props();
	const rawId = $props.id();
	const uid = rawId.replace(/[^a-zA-Z0-9]/g, '');

	const FLAME_OUTER =
		'M 605,195 C 590,150 618,120 605,76 C 626,98 648,108 666,95 C 655,70 676,40 704,26 C 694,54 716,68 742,84 C 778,106 786,158 760,204 C 736,246 668,255 628,230 Z';
	const FLAME_INNER =
		'M 642,202 C 640,170 662,155 662,132 C 676,148 692,148 706,130 C 712,108 728,96 734,86 C 748,118 756,162 732,196 C 710,224 662,226 642,202 Z';
	const EGG_WHITE =
		'M 186,44 C 242,40 278,86 264,148 C 254,194 246,210 258,254 C 270,298 228,334 166,330 C 110,326 94,300 80,260 C 66,222 30,204 38,162 C 44,128 80,108 102,84 C 124,60 148,47 186,44 Z';
</script>

{#if compact}
	<span
		class="grid size-10 place-items-center rounded-xl bg-foreground"
		role="img"
		aria-label="Dadar Mercon"
	>
		<svg viewBox="0 0 100 100" class="size-8" aria-hidden="true" focusable="false">
			<defs>
				<linearGradient id="{uid}-fo" x1="0%" y1="100%" x2="80%" y2="0%">
					<stop offset="0%" stop-color="#C81D11" />
					<stop offset="60%" stop-color="#E33214" />
					<stop offset="100%" stop-color="#D11B0F" />
				</linearGradient>
				<linearGradient id="{uid}-fi" x1="20%" y1="100%" x2="80%" y2="0%">
					<stop offset="0%" stop-color="#E67E17" />
					<stop offset="100%" stop-color="#F25C19" />
				</linearGradient>
				<radialGradient id="{uid}-yk" cx="42%" cy="38%" r="60%">
					<stop offset="0%" stop-color="#F4C40E" />
					<stop offset="75%" stop-color="#E5A600" />
					<stop offset="100%" stop-color="#D49200" />
				</radialGradient>
			</defs>
			<g transform="translate(-97.5 -4.5) scale(.25)">
				<path d={FLAME_OUTER} fill="url(#{uid}-fo)" />
				<path d={FLAME_INNER} fill="url(#{uid}-fi)" />
			</g>
			<g transform="translate(-0.1 7.2) scale(.27)">
				<path d={EGG_WHITE} fill="#ECEEF0" />
				<ellipse
					cx="172"
					cy="196"
					rx="54"
					ry="60"
					transform="rotate(-12 172 196)"
					fill="url(#{uid}-yk)"
				/>
			</g>
		</svg>
	</span>
{:else}
	<span
		class="inline-flex h-12 items-center rounded-xl bg-foreground px-3"
		role="img"
		aria-label="Dadar Mercon"
	>
		<svg viewBox="24 20 770 322" class="h-10 w-auto" aria-hidden="true" focusable="false">
			<defs>
				<linearGradient id="{uid}-fo" x1="0%" y1="100%" x2="80%" y2="0%">
					<stop offset="0%" stop-color="#C81D11" />
					<stop offset="60%" stop-color="#E33214" />
					<stop offset="100%" stop-color="#D11B0F" />
				</linearGradient>
				<linearGradient id="{uid}-fi" x1="20%" y1="100%" x2="80%" y2="0%">
					<stop offset="0%" stop-color="#E67E17" />
					<stop offset="100%" stop-color="#F25C19" />
				</linearGradient>
				<radialGradient id="{uid}-yk" cx="42%" cy="38%" r="60%">
					<stop offset="0%" stop-color="#F4C40E" />
					<stop offset="75%" stop-color="#E5A600" />
					<stop offset="100%" stop-color="#D49200" />
				</radialGradient>
			</defs>
			<path d={FLAME_OUTER} fill="url(#{uid}-fo)" />
			<path d={FLAME_INNER} fill="url(#{uid}-fi)" />
			<path d={EGG_WHITE} fill="#ECEEF0" />
			<ellipse
				cx="172"
				cy="196"
				rx="54"
				ry="60"
				transform="rotate(-12 172 196)"
				fill="url(#{uid}-yk)"
			/>
			<text
				x="292"
				y="162"
				font-size="116"
				textLength="446"
				lengthAdjust="spacingAndGlyphs"
				fill="#EAB80C"
				stroke="#EAB80C"
				stroke-width="5"
				stroke-linejoin="round"
				font-family="Fredoka, system-ui, sans-serif"
				font-weight="700"
			>
				DADAR
			</text>
			<text
				x="286"
				y="272"
				font-size="122"
				textLength="504"
				lengthAdjust="spacingAndGlyphs"
				fill="#EAB80C"
				stroke="#EAB80C"
				stroke-width="5"
				stroke-linejoin="round"
				font-family="Fredoka, system-ui, sans-serif"
				font-weight="700"
			>
				MERCON
			</text>
		</svg>
	</span>
{/if}
