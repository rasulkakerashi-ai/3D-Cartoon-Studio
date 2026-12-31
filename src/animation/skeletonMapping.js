/**
 * Name-based semantic mapping for common humanoid GLTF skeletons.
 * It reports a safe mapping only; it never edits the imported skeleton.
 */
const SIDE = {
  left: /(^|[^a-z])(left|l)([^a-z]|$)|mixamorigleft|left(?=[a-z])/,
  right: /(^|[^a-z])(right|r)([^a-z]|$)|mixamorigright|right(?=[a-z])/
};

const ROLE_RULES = [
  ['hips', /^(hips|hip|pelvis|rootpelvis)$/],
  ['spine', /^(spine|lowerback|torso)$/],
  // Mixamo's Spine1 is the chest-level segment, not a duplicate lower spine.
  ['chest', /^(chest|upperchest|thorax|spine1)$/],
  ['neck', /^(neck)$/],
  ['head', /^(head)$/],
  ['upperArm', /^(arm|upperarm|shoulder)$/],
  ['lowerArm', /^(forearm|lowerarm|elbow)$/],
  ['hand', /^(hand|wrist)$/],
  ['upperLeg', /^(upleg|upperleg|thigh)$/],
  ['lowerLeg', /^(leg|lowerleg|calf|shin)$/],
  ['foot', /^(foot|ankle)$/],
  ['toe', /^(toebase|toe|toes)$/]
];

function normalize(name) {
  return String(name || '')
    .replace(/^mixamorig/i, '')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase();
}

function sideOf(name) {
  const value = String(name || '').toLowerCase();
  if (SIDE.left.test(value)) return 'left';
  if (SIDE.right.test(value)) return 'right';
  return null;
}

function roleOf(name) {
  let value = normalize(name);
  value = value.replace(/^(left|right|l|r)/, '');
  for (const [role, pattern] of ROLE_RULES) {
    if (pattern.test(value)) return role;
  }
  return null;
}

/**
 * @returns {{bones: object, mappedCount: number, boneCount: number,
 * coverage: number, unmapped: string[], ambiguous: string[]}}
 */
export function analyzeHumanoidSkeleton(root) {
  const bones = {};
  const unmapped = [];
  const ambiguous = [];
  let boneCount = 0;
  if (!root?.traverse) return { bones, mappedCount: 0, boneCount: 0, coverage: 0, unmapped, ambiguous };

  root.traverse(node => {
    if (!node.isBone) return;
    boneCount += 1;
    const role = roleOf(node.name);
    if (!role) {
      unmapped.push(node.name || 'Unnamed bone');
      return;
    }
    const side = sideOf(node.name);
    const key = side ? side + role[0].toUpperCase() + role.slice(1) : role;
    if (bones[key]) {
      ambiguous.push(key + ': ' + bones[key].name + ' / ' + node.name);
      return;
    }
    bones[key] = node;
  });

  const mappedCount = Object.keys(bones).length;
  return {
    bones,
    mappedCount,
    boneCount,
    coverage: boneCount ? mappedCount / boneCount : 0,
    unmapped,
    ambiguous
  };
}

export function getHumanoidMappingSummary(mapping) {
  if (!mapping?.boneCount) return 'No skeletal bones';
  const required = ['hips', 'head', 'leftUpperArm', 'rightUpperArm', 'leftUpperLeg', 'rightUpperLeg'];
  const missing = required.filter(key => !mapping.bones[key]);
  const completeness = missing.length ? 'partial' : 'core body mapped';
  return mapping.mappedCount + '/' + mapping.boneCount + ' bones mapped · ' + completeness;
}
