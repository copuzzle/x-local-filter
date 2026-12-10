export const minimumPerClass = 8;

function sigmoid(value) {
  return 1 / (1 + Math.exp(-value));
}

export function score(model, vector) {
  let logit = model.bias;
  for (let i = 0; i < vector.length; i++) logit += model.weights[i] * vector[i];
  return sigmoid(logit);
}

export function train(samples) {
  const positives = samples.filter(sample => sample.label === 1).length;
  const negatives = samples.length - positives;
  if (Math.min(positives, negatives) < minimumPerClass) return null;

  const model = { bias: 0, weights: new Array(samples[0].vector.length).fill(0) };
  const gradient = new Float64Array(model.weights.length);
  // Balance both labels so that a burst of feedback for one class cannot set the prior.
  for (let epoch = 0; epoch < 100; epoch++) {
    gradient.fill(0);
    let biasGradient = 0;
    for (const { label, vector } of samples) {
      const classSize = label === 1 ? positives : negatives;
      const error = (score(model, vector) - label) / (2 * classSize);
      biasGradient += error;
      for (let i = 0; i < vector.length; i++) gradient[i] += error * vector[i];
    }
    model.bias -= 2 * biasGradient;
    for (let i = 0; i < gradient.length; i++) {
      model.weights[i] -= 2 * (gradient[i] + 0.005 * model.weights[i]);
    }
  }
  return model;
}
