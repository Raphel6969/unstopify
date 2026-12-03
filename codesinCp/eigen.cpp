#include <cmath>
#include <iostream>

using namespace std;

int main() {
  int n;
  double a[10][10], x[10], y[10];
  double scale, lambda = 0, oldLambda;

  cout << "Enter the order of matrix: ";
  cin >> n;

  if (n < 1 || n > 10) {
    cout << "Invalid Matrix order" << endl;
    return 0;
  }

  cout << "Enter matrix elements; " << endl;
  for (int i = 0; i < n; i++) {
    for (int j = 0; j < n; j++) {
      cin >> a[i][j];
    }
  }

  for (int i = 0; i < n; i++) {
    x[i] = 1.0;
  }

  for (int iter = 1; iter <= 1000; iter++) {
    // y = A*x
    for (int i = 0; i < n; i++) {
      y[i] = 0;
      for (int j = 0; j < n; j++) {
        y[i] += a[i][j] * x[j];
      }
    }

    // Normalise
    scale = fabs(y[0]);
    for (int i = 1; i < n; i++) {
      if (fabs(y[i]) > scale) {
        scale = fabs(y[i]);
      }
    }

    if (scale < 1e-12) {
      cout << "Power iteration reached zero" << endl;
      return 0;
    }

    for (int i = 0; i < n; i++) {
      x[i] = y[i] / scale;
    }

    // Rayleigh
    double numerator = 0, denominator = 0;

    for (int i = 0; i < n; i++) {
      double ax = 0;
      for (int j = 0; j < n; j++) {
        ax += a[i][j] * x[j];
      }
      numerator += x[i] * ax;
      denominator += x[i] * x[i];
    }

    oldLambda = lambda;
    lambda = numerator / denominator;

    if (iter > 1 && fabs(lambda - oldLambda) < 1e-8) {
      break;
    }

    cout << "Dominant eigenValue: " << lambda << endl;

    return 0;
  }
}
