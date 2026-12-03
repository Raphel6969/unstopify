#include <cmath>
#include <iostream>

using namespace std;
double f(double x) { return x * x * x - x - 2; }

double secant(double x0, double x1, double tolerance, int step) {
  if (step >= 100) {
    cout << "max step reached" << endl;
    return x1;
  }

  double denominator = f(x1) - f(x0);

  if (fabs(denominator) < 1e-12) {
    cout << "Too close to zero" << endl;
    return x1;
  }

  double x2 = x1 - f(x1) * (x1 - x0) / denominator;
  cout << "Iterations: " << step + 1 << " : " << x2 << endl;

  if (fabs(x2 - x1) < tolerance) {
    return x2;
  }

  return secant(x1, x2, tolerance, step + 1);
}

int main() {
  double x0, x1, tolerance;
  cout << "Enter two initial guesses: ";
  cin >> x0 >> x1;
  cout << "Enter tolerance: ";
  cin >> tolerance;
  if (tolerance <= 0) {
    cout << "Tolerance must be positive.\n";
    return 0;
  }
  cout << "Root = " << secant(x0, x1, tolerance, 0) << endl;
  return 0;
}
