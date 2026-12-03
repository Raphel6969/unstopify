#include <cmath>
#include <iostream>

using namespace std;

double f(double x) { return x * x * x - x - 2; }
double df(double x) { return 3 * x * x - 1; }

double solve(double x, double tolerance, int step) {
  if (step >= 100) {
    cout << "Max iteration reached" << endl;
    return x;
  }

  if (fabs(df(x)) < 1e-12) {
    cout << "Derivate near zero" << endl;
    return x;
  }

  double next = x - f(x) / df(x);

  cout << "Iteration " << step + 1 << " : " << next << endl;

  if (fabs(next - x) < tolerance) {
    return next;
  }

  return solve(next, tolerance, step + 1);
}

int main() {
  double x, tolerance;
  cout << "Enter initial guess: ";
  cin >> x;
  cout << "Enter tolerance: ";
  cin >> tolerance;
  if (tolerance <= 0) {
    cout << "Tolerance must be positive.\n";
    return 0;
  }
  cout << "Root = " << solve(x, tolerance, 0) << endl;
  return 0;
}
