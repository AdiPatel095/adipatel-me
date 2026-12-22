const plain = (lit, shade = lit) => [lit, shade, lit, shade];
export const PRINTS = {
    day: {
        sky: '#14808d',
        inks: [
            plain('#bcdad3', '#5c84a0'), plain('#eef5f1', '#7f9fb6'), plain('#94b8be', '#4d7092'), plain('#79bb97', '#33777c'),
            ['#ebe0e4', '#8f87b5', '#d3c1cf', '#7a70a4'], ['#f6e1d7', '#9a86b2', '#d9b3b4', '#7d6a9f'],
            ['#a5dadf', '#4d80a2', '#d6f1f1', '#6d9cbb'], ['#3f5f96', '#27346e', '#5274a8', '#35447f'],
            ['#ffffff', '#beb8dd', '#d5cfe6', '#a29ac9'], ['#e28468', '#8c527f', '#b7604f', '#6d3f6f'],
            plain('#1f7a66', '#155459'), plain('#ffffff', '#dfeaf0'), plain('#ffc94d'), plain('#1d1350'),
            plain('#ffb23e', '#c98a3f'), plain('#ffffff', '#cbc5e4'),
        ],
    },
    dawn: {
        sky: '#efc9cf',
        inks: [
            plain('#f1dfd9', '#b59cc4'), plain('#fff6ef', '#c9b3d3'), plain('#d8bfd0', '#9d86b8'), plain('#b9cbb0', '#8390ad'),
            ['#fbe9e0', '#ab95c4', '#efd0c8', '#9882b6'], ['#ffe3cc', '#a48bc0', '#f3bfae', '#8b74ae'],
            ['#f6d3d0', '#8c86c2', '#ffeae0', '#a29bd0'], ['#a585b8', '#5b4a94', '#b999c6', '#6a59a2'],
            ['#fffaf5', '#c4b4dc', '#f0dbe0', '#ab9acc'], ['#f09a83', '#9a5f93', '#d07a6c', '#824d84'],
            plain('#5f8f80', '#4a4f86'), plain('#2a1a5c', '#3d2c74'), plain('#ffc94d'), plain('#1d1350'),
            plain('#ffb23e', '#c98a3f'), plain('#ffffff', '#d2c4e4'),
        ],
    },
    dusk: {
        sky: '#dd6459',
        inks: [
            plain('#e9a889', '#7c4f86'), plain('#ffd0a6', '#94609a'), plain('#c9828a', '#6a4380'), plain('#b99a6c', '#5a4a7c'),
            ['#ffd3ab', '#71488a', '#f0a988', '#5f3a7a'], ['#ffd8ae', '#74488c', '#f2a583', '#603a7c'],
            ['#ffb795', '#56458c', '#ffd9b8', '#6a589e'], ['#a25a86', '#38296b', '#b56c93', '#47367b'],
            ['#fff1dd', '#a37bb5', '#ffd0b0', '#8a63a2'], ['#e5664f', '#6b2f68', '#b84a48', '#542459'],
            plain('#6b5a62', '#3c2a62'), plain('#fff4e6', '#fff0e0'), plain('#ffd36b'), plain('#1d1350'),
            plain('#ffc75e', '#d99a5a'), plain('#fff1dd', '#c79bc4'),
        ],
    },
    night: {
        sky: '#1a1147',
        inks: [
            plain('#241a57'), plain('#3d3179'), plain('#4a3c8a'), plain('#203060'),
            ['#2f2564', '#2f2564', '#281e5a', '#281e5a'], ['#3d2e74', '#3d2e74', '#32256a', '#32256a'],
            ['#293a7c', '#293a7c', '#3a4e92', '#3a4e92'], ['#1d1f58', '#1d1f58', '#282b68', '#282b68'],
            ['#51479a', '#51479a', '#3f3685', '#3f3685'], ['#5a3166', '#5a3166', '#4a2659', '#4a2659'],
            plain('#152a55'), plain('#f1e6fd'), plain('#ffc94d'), plain('#5fd0d0'), plain('#ffb23e'), plain('#bfeeea'),
        ],
    },
};
function channels(color) {
    return [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255);
}
export function inksOf(print) {
    return new Float32Array(PRINTS[print].inks.flat().flatMap(channels));
}
export function skyOf(print) {
    const [r, g, b] = channels(PRINTS[print].sky);
    return [r, g, b];
}
