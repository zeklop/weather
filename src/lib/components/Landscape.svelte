<script lang="ts">
	let { day, code }: { day: boolean; code: number } = $props();
	const id = $props.id();
</script>

<div class="landscape" class:night={!day} class:cloudy={code >= 3} aria-hidden="true">
	<div class="light"></div>
	<svg viewBox="0 0 640 260" preserveAspectRatio="none">
		<defs>
			<linearGradient id={id} x2="0" y2="1">
				<stop stop-color="#f8d4a9" />
				<stop offset=".35" stop-color="#7eb8c9" />
				<stop offset="1" stop-color="#23517c" />
			</linearGradient>
			<path id="{id}-fir" d="M0 0l-3 10 2-1-5 10 3-1-6 12 4-2-6 12H11L5 28l4 2-6-12 3 1L1 9l2 1z"/>
		</defs>
		{#if !day && code < 3}
			{#each Array(28) as _, i}
				<circle cx={250 + i * 113 % 390} cy={8 + i * 47 % 89} r={i % 3 / 2 + .4} fill="white" />
			{/each}
		{/if}
		<g fill="#fff5e3" opacity={code >= 3 ? 0.6 : 0.22}>
			<path d="M640 37Q600 29 569 55Q539 43 518 65Q480 60 473 71H640Z"/>
			<path d="M214 86Q236 81 266 82Q298 57 333 72Q386 40 430 84L467 88Z"/>
			<path d="M368 98L532 93L590 98ZM553 80L643 76V81Z"/>
		</g>
		<path fill="#96aec5" d="M0 150L206 80 301 135 360 109 400 132 451 102 469 108 486 99 555 135 640 86V187H0Z"/>
		<path fill="#577fa1" d="M0 62L90 109 157 95 226 129 267 119 318 91 339 103 349 101 391 136 462 163 512 130 552 109 580 78 595 92 607 90 640 117V187H0Z"/>
		<path fill="#ffe5c7" d="M493 143L552 109 580 78 568 108 545 122 551 114ZM580 78L595 92 607 90 624 105 599 97 599 104ZM267 119L318 91 309 110 303 107 296 116 295 112Z"/>
		<path fill="#34668a" d="M0 100Q125 146 253 127T435 166Q520 155 640 115V190H0Z"/>
		<path fill="url(#{id})" d="M0 172H640V260H0Z"/>
		<path fill="#164b69" d="M0 112Q260 132 313 168L417 184 279 197H0ZM640 129Q605 137 572 163L488 178H640Z"/>
		<path fill="#ffe5bf" opacity=".8" d="M401 178H479L463 181H433ZM418 184H495L455 186ZM377 191H461L432 193ZM449 197H530L462 199ZM414 205H483L424 207ZM367 217H442L404 219Z"/>
		<g fill="#0b364d">
			<path d="M0 162L298 206 392 231 640 251V260H0ZM640 174L526 202 474 210 640 218Z"/>
			{#each Array(26) as _, i}
				<use href="#{id}-fir" transform="translate({530+i*5} {202-i-40*(.2+i%7*.06+i*.022)}) scale({.2+i%7*.06+i*.022})"/>
			{/each}
		</g>
		<g fill="#092539">
			<path d="M0 210L640 259V260H0ZM640 211L458 260H640Z"/>
			{#each Array(14) as _, i}
				<use href="#{id}-fir" transform="translate({506+i*11} {251-i*3-40*(.35+i%4*.19+i*.09)}) scale({.35+i%4*.19+i*.09})"/>
			{/each}
		</g>
	</svg>
</div>

<style>
	.landscape {
		position: absolute;
		inset: 0;
		z-index: -1;
		background: linear-gradient(#258ad2, #97d8ec 33%, #ffdda4 60%);
	}
	.cloudy { background: linear-gradient(#477fa8, #b2c7d9 32%, #ffd1a2 60%); }
	.cloudy .light { opacity: .46; filter: blur(15px); }
	.night { background: linear-gradient(#102454, #4b568d 40%, #d29dba 70%); }
	.light {
		position: absolute;
		left: 71%;
		top: 27%;
		height: 25%;
		aspect-ratio: 1;
		transform: translate(-50%, -50%);
		background: #fff7cf;
		box-shadow: 0 0 55px 20px #ffdc8a;
		border-radius: 50%;
	}
	.night .light { background: #e4faff; box-shadow: 0 0 45px #a0bbff; }
	svg { position: absolute; width: 100%; height: 100%; }
	.night svg { filter: brightness(.67) hue-rotate(25deg); }
	.landscape::after {
		content: '';
		position: absolute;
		inset: 0;
		background: linear-gradient(90deg, #082947eb, #113451a6 38%, transparent 71%),
			linear-gradient(transparent 46%, #06213944 66%, #062139ef);
	}
</style>
